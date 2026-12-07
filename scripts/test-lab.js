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
console.log('lab engine: all tests passed');
