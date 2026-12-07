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
console.log('lab engine: all tests passed');
