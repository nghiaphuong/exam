// Smoke tests for the lab engine (run: node scripts/test-lab.js)
const E = require('../public/js/lab/engine');
const assert = require('assert');
const env = E.initialEnv({ initialState: { resourceGroups: [{ name: 'RG1', location: 'westeurope', tags: { CostCenter: 'IT' } }] } });
const run = l => { const r = E.cli(env, l); if (r.err) throw new Error(l + ' -> ' + r.err); return r.out; };
const bad = l => { const r = E.cli(env, l); assert(r.err, 'expected error: ' + l); return r.err; };
run('az network vnet create -g RG1 -n VNet1 --address-prefixes 10.1.0.0/16 --subnet-name app --subnet-prefixes 10.1.1.0/24');
run('az network vnet subnet create -g RG1 --vnet-name VNet1 -n data --address-prefixes 10.1.2.0/24');
bad('az network vnet subnet create -g RG1 --vnet-name VNet1 -n web --address-prefixes 10.1.2.128/25');
bad('az network vnet subnet create -g RG1 --vnet-name VNet1 -n out --address-prefixes 10.2.0.0/24');
run('az network vnet create -g RG1 -n VNet2 --address-prefixes 10.2.0.0/16 --subnet-name a --subnet-prefixes 10.2.0.0/24');
run('az network vnet peering create -g RG1 -n v1-v2 --vnet-name VNet1 --remote-vnet VNet2 --allow-vnet-access');
run('az network nsg create -g RG1 -n NSG1');
run('az network nsg rule create -g RG1 --nsg-name NSG1 -n AllowHttps --priority 200 --destination-port-ranges 443 --access Allow --protocol Tcp --direction Inbound');
bad('az network nsg rule create -g RG1 --nsg-name NSG1 -n Dup --priority 200 --destination-port-ranges 80');
run('az network vnet subnet update -g RG1 --vnet-name VNet1 -n app --network-security-group NSG1');
run('az storage account create -g RG1 -n stlab001 --sku Standard_ZRS --kind StorageV2');
bad('az storage account create -g RG1 -n STLAB --sku Standard_LRS');
run('az storage container create --account-name stlab001 -n logs');
bad('az storage container create --account-name stlab001 -n pub --public-access blob');
run('az vm create -g RG1 -n vm1 --image Ubuntu2404 --size Standard_B2s --vnet-name VNet1 --subnet app --zone 2 --admin-username azureuser --generate-ssh-keys');
run('az lock create -g RG1 -n NoDelete --lock-type CanNotDelete');
bad('az group delete -n RG1');
run('az ad user create --display-name "Ana Berg" --user-principal-name ana@contoso.onmicrosoft.com --password P@ss');
run('az ad group create --display-name Admins --mail-nickname admins');
run('az ad group member add --group Admins --member-id ana@contoso.onmicrosoft.com');
run('az role assignment create --assignee Admins --role "Virtual Machine Contributor" --resource-group RG1');
run(`az policy assignment create -n onlyWE --policy allowed-locations -g RG1 --params '{"listOfAllowedLocations":{"value":["westeurope"]}}'`);
assert(/disallowed by policy/.test(bad('az network nsg create -g RG1 -n NSG2 -l eastus')));
const lab = { tasks: [
  { id: 't1', checks: [{ resource: 'vnet', label: 'peered', where: { name: 'VNet1', 'props.peerings': { $some: { remoteVnet: 'VNet2' } } } }] },
  { id: 't2', checks: [{ resource: 'vm', label: 'zone', where: { name: 'vm1', 'props.zone': '2', 'props.size': 'Standard_B2s' } }] },
  { id: 't3', checks: [{ collection: 'roleAssignments', label: 'rbac', where: { principal: 'Admins', role: 'Virtual Machine Contributor', scope: 'rg:RG1' } }] },
  { id: 't4', checks: [{ collection: 'effectiveRole', principal: 'ana@contoso.onmicrosoft.com', scope: 'res:vm:RG1:vm1', label: 'inherit', where: { role: 'Virtual Machine Contributor' } }] },
  { id: 't5', checks: [{ resource: 'storageAccount', label: 'no', where: { 'props.sku': 'Standard_GRS' } }] },
] };
const g = E.gradeLab(lab, env);
assert.deepStrictEqual(g.map(x => x.passed), [true, true, true, true, false]);
const dyn = E.createGroup(env, { name: 'Sales', membership: 'Dynamic User', rule: '(user.department -eq "Sales") -and (user.accountEnabled -eq true)' });
assert(dyn.ok, dyn.error);
E.createUser(env, { upn: 'bo', displayName: 'Bo', department: 'Sales' });
assert.deepStrictEqual(env.groups.find(x => x.name === 'Sales').members, ['bo@contoso.onmicrosoft.com']);
// ---- AZ-104 labs 5–7 engine extensions ----
{
  const env = E.initialEnv({ initialState: { resourceGroups: [{ name: 'rg', location: 'westeurope' }], resources: [
    { type: 'vnet', name: 'hub', resourceGroup: 'rg', location: 'westeurope', props: { addressSpace: ['10.0.0.0/16'], subnets: [{ name: 'pe', prefix: '10.0.2.0/24' }], peerings: [{ name: 'h2s', remoteVnet: 'spoke' }] } },
    { type: 'nsg', name: 'nsg1', resourceGroup: 'rg', location: 'westeurope', props: { rules: [{ name: 'DenyWeb', priority: 200, direction: 'Inbound', access: 'Deny', protocol: 'TCP', source: 'Any', sourcePorts: '*', destination: 'Any', destinationPorts: '80' }] } },
    { type: 'vnet', name: 'spoke', resourceGroup: 'rg', location: 'westeurope', props: { addressSpace: ['10.1.0.0/16'], subnets: [{ name: 'web', prefix: '10.1.1.0/24', nsg: 'nsg1' }], peerings: [{ name: 's2h', remoteVnet: 'hub' }] } },
    { type: 'vm', name: 'vm1', resourceGroup: 'rg', location: 'westeurope', props: { vnet: 'spoke', subnet: 'web', nicNsg: 'None', nic: 'vm1-nic', privateIp: '10.1.1.4', dataDisks: [{ name: 'vm1-data', lun: 0, sizeGiB: 128, sku: 'Premium_LRS' }] } },
  ] } });
  const run = l => { const r = E.cli(env, l); if (r.err) throw new Error(l + ' -> ' + r.err); return r.out; };
  const bad = (l, re) => { const r = E.cli(env, l); assert(r.err, 'expected error: ' + l); if (re) assert(re.test(r.err), l + ' -> ' + r.err); return r.err; };
  const acc = () => env.resources.find(r => r.name === 'stx01');
  // point-in-time restore needs versioning + change feed + soft delete longer than the restore window
  run('az storage account create -g rg -n stx01 --sku Standard_LRS --kind StorageV2');
  bad('az storage account blob-service-properties update -g rg --account-name stx01 --enable-restore-policy true --restore-days 5');
  bad('az storage account blob-service-properties update -g rg --account-name stx01 --enable-versioning true --enable-change-feed true --enable-delete-retention true --delete-retention-days 7 --enable-restore-policy true --restore-days 7');
  run('az storage account blob-service-properties update -g rg --account-name stx01 --enable-versioning true --enable-change-feed true --enable-delete-retention true --delete-retention-days 14 --enable-restore-policy true --restore-days 7');
  assert.strictEqual(acc().props.pointInTimeRestoreDays, 7);
  // lifecycle policy with only a version action is valid; blobTypes is required
  run(`az storage account management-policy create -g rg --account-name stx01 --policy '{"rules":[{"name":"v","enabled":true,"type":"Lifecycle","definition":{"filters":{"blobTypes":["blockBlob"]},"actions":{"version":{"delete":{"daysAfterCreationGreaterThan":90}}}}}]}'`);
  assert.strictEqual(acc().props.lifecycleRules[0].deleteVersionsAfterDays, 90);
  bad(`az storage account management-policy create -g rg --account-name stx01 --policy '{"rules":[{"name":"v","definition":{"filters":{},"actions":{}}}]}'`);
  // immutability: a locked policy can only be extended
  run('az storage container-rm create -g rg --storage-account stx01 -n logs');
  run('az storage container immutability-policy create -g rg --account-name stx01 -c logs --period 30');
  bad('az storage container immutability-policy lock -g rg --account-name stx01 -c logs');
  run('az storage container immutability-policy lock -g rg --account-name stx01 -c logs --if-match "*"');
  bad('az storage container immutability-policy create -g rg --account-name stx01 -c logs --period 10');
  run('az storage container immutability-policy create -g rg --account-name stx01 -c logs --period 60');
  assert.strictEqual(acc().props.containers.find(c => c.name === 'logs').immutabilityState, 'Locked');
  // stored access policies: canonical permission order, ISO expiry, at most 5 per container
  run('az storage container policy create --account-name stx01 -c logs -n p1 --permissions lr --expiry 2027-01-01T00:00:00Z --auth-mode key');
  assert.strictEqual(acc().props.accessPolicies[0].permissions, 'rl');
  bad('az storage container policy create --account-name stx01 -c logs -n bad --permissions r --expiry tomorrow');
  for (let i = 2; i <= 5; i++) run(`az storage container policy create --account-name stx01 -c logs -n p${i} --permissions r --expiry 2027-01-01T00:00:00Z`);
  bad('az storage container policy create --account-name stx01 -c logs -n p6 --permissions r --expiry 2027-01-01T00:00:00Z');
  // encryption scope must exist before a container can use it
  bad('az storage container-rm create -g rg --storage-account stx01 -n hrdocs --default-encryption-scope nope', /scope/i);
  run('az storage account encryption-scope create -g rg --account-name stx01 -n scope1 --key-source Microsoft.Storage');
  run('az storage container-rm create -g rg --storage-account stx01 -n hrdocs --default-encryption-scope scope1 --deny-encryption-scope-override true');
  // file share snapshots via the portal action and the CLI
  run('az storage share-rm create -g rg --storage-account stx01 -n share1 --quota 100');
  assert(E.childAction(env, 'storageAccount', 'stx01', 'rg', 'fileShares', 'share1', 'snapshot').ok);
  run('az storage share-rm snapshot -g rg --storage-account stx01 -n share1');
  assert.strictEqual(acc().props.fileShares.find(x => x.name === 'share1').snapshots.length, 2);
  // $() substitution, --query -o tsv, private endpoint + DNS zone group writes the A record
  assert.strictEqual(run('az storage account show -g rg -n stx01 --query id -o tsv').trim(), E.armId(env, acc()));
  run('az network private-dns zone create -g rg -n privatelink.blob.core.windows.net');
  bad('az network private-endpoint create -g rg -n pe1 --vnet-name hub --subnet pe --private-connection-resource-id $(az storage account show -g rg -n stx01 --query id -o tsv) --group-id vault');
  run('az network private-endpoint create -g rg -n pe1 --vnet-name hub --subnet pe --private-connection-resource-id $(az storage account show -g rg -n stx01 --query id -o tsv) --group-id blob --connection-name c1');
  run('az network private-endpoint dns-zone-group create -g rg --endpoint-name pe1 -n default --private-dns-zone privatelink.blob.core.windows.net --zone-name blob');
  const rec = env.resources.find(r => r.type === 'privateDnsZone').props.records.find(r => r.name === 'stx01');
  assert(rec && rec.type === 'A' && /^10\.0\.2\./.test(rec.value), JSON.stringify(rec));
  bad('az network private-endpoint create -g rg -n pe2 --vnet-name hub --subnet pe --private-connection-resource-id $(az storage account show -g rg -n nosuch --query id -o tsv) --group-id blob');
  // ACR pull needs the image in the registry and an Acr* role for the identity
  run('az acr create -g rg -n acrx01 --sku Standard');
  run('az identity create -g rg -n id1');
  bad('az container create -g rg -n aci1 --image acrx01.azurecr.io/app:1.0 --assign-identity id1 --acr-identity id1');
  run('az acr import -n acrx01 --source mcr.microsoft.com/azuredocs/aci-helloworld:latest --image app:1.0');
  bad('az container create -g rg -n aci1 --image acrx01.azurecr.io/app:1.0 --assign-identity id1 --acr-identity id1', /AcrPull|role|permission/i);
  run('az role assignment create --assignee-object-id $(az identity show -g rg -n id1 --query principalId -o tsv) --role AcrPull --scope $(az acr show -n acrx01 --query id -o tsv)');
  run('az container create -g rg -n aci1 --image acrx01.azurecr.io/app:1.0 --assign-identity id1 --acr-identity id1');
  // disks: a snapshot keeps the source size; data disks can grow but not shrink
  run('az snapshot create -g rg -n snap1 --source vm1-data --incremental true');
  assert.strictEqual(env.resources.find(r => r.name === 'snap1').props.sizeGiB, 128);
  run('az disk update -g rg -n vm1-data --size-gb 256');
  bad('az disk update -g rg -n vm1-data --size-gb 64');
  // load balancer: implicit SNAT on a rule conflicts with an outbound rule on the same pool; ports are multiples of 8
  run('az network public-ip create -g rg -n pip1 --sku Standard');
  run('az network lb create -g rg -n lb1 --sku Standard --public-ip-address pip1 --frontend-ip-name fe1 --backend-pool-name bp1');
  run('az network nic ip-config address-pool add -g rg --nic-name vm1-nic --ip-config-name ipconfig1 --lb-name lb1 --address-pool bp1');
  run('az network lb probe create -g rg --lb-name lb1 -n hp1 --protocol Http --port 80 --path /health');
  bad('az network lb probe create -g rg --lb-name lb1 -n hp2 --protocol Http --port 80 --path health');
  run('az network lb rule create -g rg --lb-name lb1 -n r1 --protocol Tcp --frontend-port 80 --backend-port 80 --backend-pool-name bp1 --probe-name hp1');
  bad('az network lb outbound-rule create -g rg --lb-name lb1 -n o1 --frontend-ip-configs fe1 --address-pool bp1 --protocol All');
  assert(E.removeChild(env, 'loadBalancer', 'lb1', 'rg', 'rules', 'r1').ok);
  bad('az network lb outbound-rule create -g rg --lb-name lb1 -n o1 --frontend-ip-configs fe1 --address-pool bp1 --protocol All --outbound-ports 1001');
  run('az network lb outbound-rule create -g rg --lb-name lb1 -n o1 --frontend-ip-configs fe1 --address-pool bp1 --protocol All --outbound-ports 1000');
  // VPN gateway: GatewaySubnet required, non-AZ SKUs blocked; useRemoteGateways needs a gateway in the remote VNet
  bad('az network vnet peering update -g rg --vnet-name spoke -n s2h --set useRemoteGateways=true');
  run('az network public-ip create -g rg -n pipgw --sku Standard');
  bad('az network vnet-gateway create -g rg -n gw1 --vnet hub --public-ip-addresses pipgw --gateway-type Vpn --vpn-type RouteBased --sku VpnGw1AZ', /GatewaySubnet/);
  run('az network vnet subnet create -g rg --vnet-name hub -n GatewaySubnet --address-prefixes 10.0.255.0/27');
  bad('az network vnet-gateway create -g rg -n gw1 --vnet hub --public-ip-addresses pipgw --gateway-type Vpn --vpn-type RouteBased --sku VpnGw1', /AZ/);
  run('az network vnet-gateway create -g rg -n gw1 --vnet hub --public-ip-addresses pipgw --gateway-type Vpn --vpn-type RouteBased --sku VpnGw1AZ --no-wait');
  run('az network vnet peering update -g rg --vnet-name hub -n h2s --set allowGatewayTransit=true');
  run('az network vnet peering update -g rg --vnet-name spoke -n s2h --set useRemoteGateways=true');
  bad('az network local-gateway create -g rg -n lgw1 --gateway-ip-address 10.9.9.9 --local-address-prefixes 192.168.0.0/24');
  run('az network local-gateway create -g rg -n lgw1 --gateway-ip-address 203.0.113.9 --local-address-prefixes 192.168.0.0/24');
  run('az network vpn-connection create -g rg -n cn1 --vnet-gateway1 gw1 --local-gateway2 lgw1 --shared-key abc123');
  // flow logs: NSG flow logs are retired, VNet flow logs work
  run('az storage account create -g rg -n stlogs01 --sku Standard_LRS');
  bad('az network watcher flow-log create -l westeurope -g rg -n fl0 --nsg nsg1 --storage-account stlogs01');
  run('az network watcher flow-log create -l westeurope -g rg -n fl1 --vnet spoke --storage-account stlogs01 --retention 30');
  // IP flow verify: user + default NSG rules, and the ipFlow grader collection
  let f = E.ipFlowVerify(env, { vm: 'vm1', direction: 'Inbound', protocol: 'TCP', local: '10.1.1.4:80', remote: '203.0.113.5:5000' });
  assert.deepStrictEqual([f.access, f.ruleName], ['Deny', 'securityRules/DenyWeb']);
  f = E.ipFlowVerify(env, { vm: 'vm1', direction: 'Inbound', protocol: 'TCP', local: '10.1.1.4:22', remote: '10.0.2.10:5000' });
  assert.deepStrictEqual([f.access, f.ruleName], ['Allow', 'defaultSecurityRules/AllowVnetInBound']);
  f = E.ipFlowVerify(env, { vm: 'vm1', direction: 'Inbound', protocol: 'TCP', local: '10.1.1.4:22', remote: '192.168.0.7:5000' });
  assert.strictEqual(f.access, 'Allow', 'on-premises prefixes reached via gateway transit count as VirtualNetwork');
  f = E.ipFlowVerify(env, { vm: 'vm1', direction: 'Inbound', protocol: 'TCP', local: '10.1.1.4:22', remote: '203.0.113.5:5000' });
  assert.deepStrictEqual([f.access, f.ruleName], ['Deny', 'defaultSecurityRules/DenyAllInBound']);
  assert(/Deny/.test(run('az network watcher test-ip-flow -g rg --vm vm1 --direction Inbound --protocol TCP --local 10.1.1.4:80 --remote 203.0.113.5:5000')));
  const chk = { id: 't', checks: [{ label: 'http', collection: 'ipFlow', vm: 'vm1', rg: 'rg', direction: 'Inbound', protocol: 'TCP', local: '10.1.1.4:80', remote: '203.0.113.5:5000', where: { access: 'Allow' } }] };
  assert.strictEqual(E.gradeTask(env, chk).passed, false);
  run('az network nsg rule update -g rg --nsg-name nsg1 -n DenyWeb --access Allow');
  assert.strictEqual(E.gradeTask(env, chk).passed, true);
}
// ---- AZ-305 labs 4-6: private endpoints, SQL pools/Hyperscale, Cosmos DB, Service Bus, Functions, APIM, Redis, DINE policy ----
{
  const S = '/subscriptions/8f3c2a10-4b7e-4d2a-9c61-5a0e7d9b1c42/resourceGroups/RG5/providers';
  const e5 = E.initialEnv({ initialState: { resourceGroups: [{ name: 'RG5', location: 'swedencentral' }] } });
  const ok = l => { const r = E.cli(e5, l); if (r.err) throw new Error(l + ' -> ' + r.err); return r.out; };
  const no = (l, re) => { const r = E.cli(e5, l); assert(r.err, 'expected error: ' + l); if (re) assert(re.test(r.err), `${l} -> ${r.err}`); return r.err; };
  const get = (type, name) => e5.resources.find(r => r.type === type && r.name === name);
  ok('az network vnet create -g RG5 -n v5 --address-prefixes 10.5.0.0/16 --subnet-name pe --subnet-prefixes 10.5.1.0/24');
  ok('az network vnet subnet create -g RG5 --vnet-name v5 -n func --address-prefixes 10.5.2.0/24');
  // repeated flags are kept in args._rep (cosmosdb --locations, action-group --action)
  ok('az cosmosdb create -g RG5 -n cos5 --default-consistency-level Session --enable-multiple-write-locations true --locations regionName=swedencentral failoverPriority=0 isZoneRedundant=True --locations regionName=norwayeast failoverPriority=1 isZoneRedundant=False');
  assert.strictEqual(get('cosmosAccount', 'cos5').location, 'swedencentral');
  assert.strictEqual(get('cosmosAccount', 'cos5').props.availabilityZones, true);
  assert.deepStrictEqual(get('cosmosAccount', 'cos5').props.regions.map(r => r.name), ['norwayeast']);
  no('az cosmosdb update -g RG5 -n cos5 --default-consistency-level Strong', /Strong consistency/);
  ok('az cosmosdb sql database create -g RG5 -a cos5 -n db');
  no('az cosmosdb sql container create -g RG5 -a cos5 -d db -n c1 -p customerId --max-throughput 4000', /\//);
  no('az cosmosdb sql container create -g RG5 -a cos5 -d db -n c1 -p /customerId --max-throughput 1500', /multiple of 1000/);
  ok('az cosmosdb sql container create -g RG5 -a cos5 -d db -n c1 -p /customerId --max-throughput 4000');
  ok('az monitor action-group create -g RG5 -n ag5 --short-name ag5 --action email m a@b.test --action sms s 47 91234567');
  assert.deepStrictEqual(get('actionGroup', 'ag5').props.receivers.map(r => r.type), ['Email', 'SMS']);
  // SQL elastic pool and Hyperscale design rules
  ok('az sql server create -g RG5 -n sql5 -l swedencentral --enable-ad-only-auth');
  no('az sql elastic-pool create -g RG5 -s sql5 -n p1 -e GeneralPurpose -f Gen5 -c 2 --db-max-capacity 4', /cannot exceed/);
  ok('az sql elastic-pool create -g RG5 -s sql5 -n p1 -e GeneralPurpose -f Gen5 -c 4 --db-min-capacity 0 --db-max-capacity 2');
  ok('az sql db create -g RG5 -s sql5 -n t1 --service-objective S0');
  ok('az sql db update -g RG5 -s sql5 -n t1 --elastic-pool p1');
  assert.strictEqual(get('sqlDatabase', 't1').props.elasticPoolName, 'p1');
  no('az sql db create -g RG5 -s sql5 -n h0 -e GeneralPurpose -f Gen5 -c 2 --ha-replicas 1', /Hyperscale/);
  no('az sql db create -g RG5 -s sql5 -n h0 -e Hyperscale -f Gen5 -c 2 --zone-redundant true --backup-storage-redundancy Zone', /replica/);
  ok('az sql db create -g RG5 -s sql5 -n h1 -e Hyperscale -f Gen5 -c 4 --ha-replicas 1 --zone-redundant true --backup-storage-redundancy GeoZone');
  assert.strictEqual(get('sqlDatabase', 'h1').props.backupRedundancy, 'Geo-zone-redundant');
  // private endpoint + DNS zone group; dfs needs a hierarchical namespace; archive is rejected on GZRS
  ok('az storage account create -g RG5 -n st5flat --sku Standard_ZRS');
  no(`az network private-endpoint create -g RG5 -n pe0 --vnet-name v5 --subnet pe --private-connection-resource-id ${S}/Microsoft.Storage/storageAccounts/st5flat --group-id dfs --connection-name c`, /hierarchical/i);
  ok('az storage account create -g RG5 -n st5lake --sku Standard_RAGZRS --enable-hierarchical-namespace true');
  no(`az storage account management-policy create -g RG5 --account-name st5lake --policy '{"rules":[{"name":"a","definition":{"actions":{"baseBlob":{"tierToArchive":{"daysAfterModificationGreaterThan":90}}},"filters":{"blobTypes":["blockBlob"]}}}]}'`, /Archive/);
  ok('az network private-dns zone create -g RG5 -n privatelink.dfs.core.windows.net');
  ok(`az network private-endpoint create -g RG5 -n pe1 --vnet-name v5 --subnet pe --private-connection-resource-id ${S}/Microsoft.Storage/storageAccounts/st5lake --group-id dfs --connection-name c`);
  assert.strictEqual(get('privateEndpoint', 'pe1').props.privateIp, '10.5.1.4');
  ok('az network private-endpoint dns-zone-group create -g RG5 --endpoint-name pe1 -n default --private-dns-zone privatelink.dfs.core.windows.net --zone-name dfs');
  assert.strictEqual(get('privateEndpoint', 'pe1').props.privateDnsZone, 'privatelink.dfs.core.windows.net');
  assert(get('privateDnsZone', 'privatelink.dfs.core.windows.net').props.records.some(r => r.name === 'st5lake' && r.value === '10.5.1.4'));
  // portal path: DNS integration creates and links the zone automatically
  assert(E.createResource(e5, 'privateEndpoint', { name: 'pe2', resourceGroup: 'RG5', props: { targetType: 'storageAccount', target: 'st5lake', groupId: 'blob', vnet: 'v5', subnet: 'pe', integrateDns: true } }).ok);
  assert(get('privateDnsZone', 'privatelink.blob.core.windows.net').props.vnetLinks.some(l => l.vnet === 'v5'));
  // Service Bus: Standard cannot use private endpoints, Basic has no topics, sessions are immutable
  ok('az servicebus namespace create -g RG5 -n sb5std --sku Standard');
  no(`az network private-endpoint create -g RG5 -n pe3 --vnet-name v5 --subnet pe --private-connection-resource-id ${S}/Microsoft.ServiceBus/namespaces/sb5std --group-id namespace --connection-name c`, /Premium/);
  no('az servicebus namespace update -g RG5 -n sb5std --public-network-access Disabled', /Premium/);
  ok('az servicebus namespace create -g RG5 -n sb5basic --sku Basic');
  no('az servicebus topic create -g RG5 --namespace-name sb5basic -n t', /Basic/);
  ok('az servicebus queue create -g RG5 --namespace-name sb5std -n q --enable-session true --enable-duplicate-detection true --duplicate-detection-history-time-window PT10M --max-delivery-count 5');
  assert.strictEqual(E.updateChild(e5, 'serviceBusNamespace', 'sb5std', 'RG5', 'queues', 'q', { requiresSession: false }).ok, false);
  no('az servicebus queue create -g RG5 --namespace-name sb5std -n q2 --enable-duplicate-detection true --duplicate-detection-history-time-window PT10S', /window/i);
  ok('az servicebus topic create -g RG5 --namespace-name sb5std -n ev');
  ok('az servicebus topic subscription create -g RG5 --namespace-name sb5std --topic-name ev -n eu');
  ok(`az servicebus topic subscription rule create -g RG5 --namespace-name sb5std --topic-name ev --subscription-name eu -n r --filter-sql-expression "region = 'EU'"`);
  assert.strictEqual(get('serviceBusNamespace', 'sb5std').props.subscriptions[0].filterSql, "region = 'EU'");
  // Functions: Flex needs a Microsoft.App/environments delegation; Consumption has no VNet integration
  ok('az storage account create -g RG5 -n st5func --sku Standard_LRS');
  ok('az functionapp create -g RG5 -n fn5 -s st5func --flexconsumption-location swedencentral --runtime dotnet-isolated --runtime-version 10.0');
  no('az functionapp vnet-integration add -g RG5 -n fn5 --vnet v5 --subnet func', /Microsoft\.App\/environments/);
  ok('az network vnet subnet update -g RG5 --vnet-name v5 -n func --delegations Microsoft.App/environments');
  ok('az functionapp vnet-integration add -g RG5 -n fn5 --vnet v5 --subnet func');
  ok('az functionapp create -g RG5 -n fn5c -s st5func --consumption-plan-location swedencentral --runtime node --runtime-version 22');
  no('az functionapp vnet-integration add -g RG5 -n fn5c --vnet v5 --subnet func', /Consumption/);
  // Event Grid: the function endpoint must exist
  ok(`az eventgrid system-topic create -g RG5 -n eg5 --topic-type Microsoft.Storage.StorageAccounts --source ${S}/Microsoft.Storage/storageAccounts/st5lake`);
  no(`az eventgrid system-topic event-subscription create -g RG5 --system-topic-name eg5 -n s0 --endpoint-type azurefunction --endpoint ${S}/Microsoft.Web/sites/nope/functions/F`);
  ok(`az eventgrid system-topic event-subscription create -g RG5 --system-topic-name eg5 -n s1 --endpoint-type azurefunction --endpoint ${S}/Microsoft.Web/sites/fn5/functions/F --included-event-types Microsoft.Storage.BlobCreated --subject-ends-with .pdf`);
  // API Management: VNet injection only on Developer/Premium/Premium v2; Redis: RediSearch needs EnterpriseCluster
  ok('az apim create -g RG5 -n apim5 --publisher-name T --publisher-email a@b.test --sku-name Standard');
  no(`az apim update -g RG5 -n apim5 --virtual-network Internal --set virtualNetworkConfiguration.subnetResourceId=${S}/Microsoft.Network/virtualNetworks/v5/subnets/pe`, /Premium/);
  no('az redisenterprise create -g RG5 --cluster-name r5 --sku Balanced_B5 --clustering-policy OSSCluster --modules name=RediSearch', /Enterprise/);
  no('az redisenterprise create -g RG5 --cluster-name r5 --sku Enterprise_E10', /Azure Managed Redis/);
  ok('az redisenterprise create -g RG5 --cluster-name r5 --sku Balanced_B5 --clustering-policy EnterpriseCluster --modules name=RediSearch --public-network-access Disabled');
  // Defender plan rules
  ok('az security pricing create -n StorageAccounts --tier Standard --subplan DefenderForStorageV2 --extensions name=OnUploadMalwareScanning isEnabled=True');
  assert.strictEqual(get('defenderPlan', 'StorageAccounts').props.malwareScanning, true);
  no('az security pricing create -n VirtualMachines --tier Standard --subplan PerKeyVault');
  // deployIfNotExists: identity required; remediation needs the role, then fixes existing vaults; new vaults are covered on creation
  ok('az monitor log-analytics workspace create -g RG5 -n law5 --retention-time 90');
  ok('az keyvault create -g RG5 -n kv5old');
  const P = `--policy 6b359d8f-f88d-4052-aa7c-32015963ecc1 --params '{"logAnalytics":{"value":"law5"},"categoryGroup":{"value":"allLogs"}}'`;
  no(`az policy assignment create -n pa0 -g RG5 ${P}`, /managed identity/);
  ok(`az policy assignment create -n pa1 -g RG5 ${P} --mi-system-assigned --location swedencentral`);
  no('az policy remediation create -n rem1 --policy-assignment pa1', /Log Analytics Contributor/);
  ok(`az policy assignment create -n pa2 -g RG5 ${P} --mi-system-assigned --location swedencentral --role "Log Analytics Contributor"`);
  ok('az policy remediation create -n rem2 --policy-assignment pa2');
  assert(get('keyVault', 'kv5old').props.diagnosticSettings.some(d => d.workspace === 'law5' && d.logs === 'allLogs'));
  ok('az keyvault create -g RG5 -n kv5new');
  assert.strictEqual(get('keyVault', 'kv5new').props.diagnosticSettings.length, 1);
  ok('az monitor log-analytics workspace table update -g RG5 --workspace-name law5 -n AzureActivity --retention-time 90 --total-retention-time 730');
  no('az monitor log-analytics workspace table update -g RG5 --workspace-name law5 -n SigninLogs --retention-time 90 --total-retention-time 30', /retention/i);
}
console.log('lab engine: all tests passed');
