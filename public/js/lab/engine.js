// Simulated Azure environment for hands-on labs (browser + Node).
// Holds the resource model, validation rules close to the real platform, Azure Policy enforcement,
// a subset of Azure CLI, and the grader that evaluates lab task checks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LabEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------------------------------
  // Reference data
  // ------------------------------------------------------------------------------------------
  const LOCATIONS = [
    ['eastus', 'East US'], ['eastus2', 'East US 2'], ['centralus', 'Central US'], ['westus2', 'West US 2'], ['westus3', 'West US 3'],
    ['canadacentral', 'Canada Central'], ['brazilsouth', 'Brazil South'], ['northeurope', 'North Europe'], ['westeurope', 'West Europe'],
    ['uksouth', 'UK South'], ['ukwest', 'UK West'], ['francecentral', 'France Central'], ['germanywestcentral', 'Germany West Central'],
    ['swedencentral', 'Sweden Central'], ['norwayeast', 'Norway East'], ['norwaywest', 'Norway West'], ['switzerlandnorth', 'Switzerland North'],
    ['southeastasia', 'Southeast Asia'], ['eastasia', 'East Asia'], ['japaneast', 'Japan East'], ['australiaeast', 'Australia East'],
    ['centralindia', 'Central India'], ['koreacentral', 'Korea Central'],
  ];
  const LOC_KEYS = LOCATIONS.map(l => l[0]);
  const PAIRS = { eastus: 'westus', eastus2: 'centralus', centralus: 'eastus2', westus2: 'westcentralus', northeurope: 'westeurope', westeurope: 'northeurope', uksouth: 'ukwest', ukwest: 'uksouth', norwayeast: 'norwaywest', norwaywest: 'norwayeast', southeastasia: 'eastasia', eastasia: 'southeastasia', japaneast: 'japanwest', australiaeast: 'australiasoutheast', francecentral: 'francesouth', germanywestcentral: 'germanynorth', switzerlandnorth: 'switzerlandwest', canadacentral: 'canadaeast', centralindia: 'southindia', koreacentral: 'koreasouth', brazilsouth: 'southcentralus' };

  const ROLES = [
    ['Owner', 'Grants full access to manage all resources, including the ability to assign roles in Azure RBAC.'],
    ['Contributor', 'Grants full access to manage all resources, but does not allow you to assign roles in Azure RBAC.'],
    ['Reader', 'View all resources, but does not allow you to make any changes.'],
    ['User Access Administrator', 'Lets you manage user access to Azure resources.'],
    ['Role Based Access Control Administrator', 'Manage access to Azure resources by assigning roles using Azure RBAC (cannot manage access in other ways such as Azure Policy).'],
    ['Virtual Machine Contributor', 'Create and manage virtual machines, manage disks, install and run software. Does not grant access to the VM or the network/storage it is connected to.'],
    ['Virtual Machine Administrator Login', 'View Virtual Machines in the portal and login as administrator.'],
    ['Virtual Machine User Login', 'View Virtual Machines in the portal and login as a regular user.'],
    ['Network Contributor', 'Lets you manage networks, but not access to them.'],
    ['Storage Account Contributor', 'Permits management of storage accounts. Provides access to the account key.'],
    ['Storage Blob Data Owner', 'Provides full access to Azure Storage blob containers and data, including assigning POSIX access control.'],
    ['Storage Blob Data Contributor', 'Read, write, and delete Azure Storage containers and blobs.'],
    ['Storage Blob Data Reader', 'Read and list Azure Storage containers and blobs.'],
    ['Storage File Data SMB Share Contributor', 'Allows read, write, and delete access on files/directories in Azure file shares over SMB.'],
    ['Storage File Data SMB Share Reader', 'Allows read access on files/directories in Azure file shares over SMB.'],
    ['Key Vault Administrator', 'Perform all data plane operations on a key vault and all objects in it.'],
    ['Key Vault Secrets User', 'Read secret contents.'],
    ['Key Vault Secrets Officer', 'Perform any action on the secrets of a key vault, except manage permissions.'],
    ['Backup Contributor', 'Lets you manage backup service, but cannot create vaults and give access to others.'],
    ['Backup Operator', 'Lets you manage backup services, except removal of backup, vault creation and giving access to others.'],
    ['Backup Reader', 'Can view backup services, but cannot make changes.'],
    ['Monitoring Contributor', 'Can read all monitoring data and update monitoring settings.'],
    ['Monitoring Reader', 'Can read all monitoring data.'],
    ['Log Analytics Contributor', 'Can read all monitoring data and edit monitoring settings.'],
    ['Log Analytics Reader', 'Can view and search all monitoring data as well as view monitoring settings.'],
    ['Website Contributor', 'Lets you manage websites (not web plans), but not access to them.'],
    ['Tag Contributor', 'Lets you manage tags on entities, without providing access to the entities themselves.'],
    ['Resource Policy Contributor', 'Users with rights to create/modify resource policy, create support ticket and read resources/hierarchy.'],
    ['Cost Management Reader', 'Can view cost data and configuration (e.g. budgets, exports).'],
    ['Cost Management Contributor', 'Can view costs and manage cost configuration (e.g. budgets, exports).'],
    ['AcrPull', 'Pull artifacts from a container registry.'],
    ['AcrPush', 'Push artifacts to or pull artifacts from a container registry.'],
    ['SQL DB Contributor', 'Lets you manage SQL databases, but not access to them.'],
  ];
  const ROLE_NAMES = ROLES.map(r => r[0]);

  // Built-in policy definitions that the simulator understands (and enforces when effect = deny/modify).
  const POLICIES = [
    { id: 'allowed-locations', defId: 'e56962a6-4747-49cd-b67b-bf8b01975c4c', name: 'Allowed locations', effect: 'Deny', params: [{ k: 'listOfAllowedLocations', label: 'Allowed locations', kind: 'locations' }], desc: 'Restrict the locations your organization can specify when deploying resources. Does not apply to resource groups or global resources.' },
    { id: 'allowed-locations-rg', name: 'Allowed locations for resource groups', effect: 'Deny', params: [{ k: 'listOfAllowedLocations', label: 'Allowed locations', kind: 'locations' }], desc: 'Restrict the locations where resource groups can be created.' },
    { id: 'allowed-vm-skus', name: 'Allowed virtual machine size SKUs', effect: 'Deny', params: [{ k: 'listOfAllowedSKUs', label: 'Allowed size SKUs', kind: 'vmSizes' }], desc: 'Specify a set of virtual machine size SKUs that your organization can deploy.' },
    { id: 'require-tag', defId: '871b6d14-10aa-478d-b590-94f262ecfa99', name: 'Require a tag on resources', effect: 'Deny', params: [{ k: 'tagName', label: 'Tag name', kind: 'text' }], desc: 'Enforces existence of a tag. Does not apply to resource groups.' },
    { id: 'require-tag-rg', name: 'Require a tag on resource groups', effect: 'Deny', params: [{ k: 'tagName', label: 'Tag name', kind: 'text' }], desc: 'Enforces existence of a tag on resource groups.' },
    { id: 'require-tag-value', name: 'Require a tag and its value on resources', effect: 'Deny', params: [{ k: 'tagName', label: 'Tag name', kind: 'text' }, { k: 'tagValue', label: 'Tag value', kind: 'text' }], desc: 'Enforces a required tag and its value. Does not apply to resource groups.' },
    { id: 'inherit-tag-rg', name: 'Inherit a tag from the resource group if missing', effect: 'Modify', params: [{ k: 'tagName', label: 'Tag name', kind: 'text' }], desc: 'Adds the specified tag with its value from the parent resource group when any resource missing this tag is created or updated.' },
    { id: 'add-tag', name: 'Add a tag to resources', effect: 'Modify', params: [{ k: 'tagName', label: 'Tag name', kind: 'text' }, { k: 'tagValue', label: 'Tag value', kind: 'text' }], desc: 'Adds the specified tag and value when any resource missing this tag is created or updated.' },
    { id: 'not-allowed-types', name: 'Not allowed resource types', effect: 'Deny', params: [{ k: 'listOfResourceTypesNotAllowed', label: 'Not allowed resource types', kind: 'types' }], desc: 'Restrict which resource types can be deployed in your environment.' },
    { id: 'storage-secure-transfer', name: 'Secure transfer to storage accounts should be enabled', effect: 'Audit', params: [], desc: 'Audit requirement of Secure transfer in your storage account.' },
    { id: 'vm-managed-disks', name: 'Audit VMs that do not use managed disks', effect: 'Audit', params: [], desc: 'This policy audits VMs that do not use managed disks.' },
  ];

  const VM_SIZES = ['Standard_B1s', 'Standard_B2s', 'Standard_B2ms', 'Standard_D2s_v5', 'Standard_D4s_v5', 'Standard_D8s_v5', 'Standard_D2as_v5', 'Standard_E2s_v5', 'Standard_E4s_v5', 'Standard_F2s_v2', 'Standard_F4s_v2'];
  const VM_IMAGES = ['Ubuntu Server 24.04 LTS', 'Ubuntu Server 22.04 LTS', 'Debian 12', 'Red Hat Enterprise Linux 9', 'Windows Server 2025 Datacenter', 'Windows Server 2022 Datacenter: Azure Edition', 'Windows Server 2022 Datacenter', 'Windows 11 Enterprise'];
  const SERVICE_TAGS = ['Any', 'Internet', 'VirtualNetwork', 'AzureLoadBalancer', 'Storage', 'Sql', 'AzureCloud', 'AzureMonitor', 'AzureKeyVault'];

  // ------------------------------------------------------------------------------------------
  // Resource types. Field "k" is stored on the resource under props.<k> (except name/location/tags).
  // kind: text | number | bool | select | multi | ref | subnet | cidrs | locationOrGlobal
  // ------------------------------------------------------------------------------------------
  const yes = { kind: 'bool' };
  const T = {
    storageAccount: {
      label: 'Storage account', plural: 'Storage accounts', category: 'Storage', provider: 'Microsoft.Storage/storageAccounts', icon: 'storage',
      nameRule: { re: /^[a-z0-9]{3,24}$/, msg: 'Storage account names must be 3–24 characters, lowercase letters and numbers only.', globalUnique: true },
      fields: [
        { k: 'performance', label: 'Performance', kind: 'select', options: ['Standard', 'Premium'], def: 'Standard', tab: 'Basics' },
        { k: 'sku', label: 'Redundancy', kind: 'select', options: ['Standard_LRS', 'Standard_ZRS', 'Standard_GRS', 'Standard_RAGRS', 'Standard_GZRS', 'Standard_RAGZRS', 'Premium_LRS', 'Premium_ZRS'], def: 'Standard_RAGRS', tab: 'Basics', edit: true },
        { k: 'kind', label: 'Account kind', kind: 'select', options: ['StorageV2', 'BlockBlobStorage', 'FileStorage'], def: 'StorageV2', tab: 'Basics' },
        { k: 'hierarchicalNamespace', label: 'Enable hierarchical namespace (Data Lake Storage)', ...yes, def: false, tab: 'Advanced' },
        { k: 'accessTier', label: 'Default access tier', kind: 'select', options: ['Hot', 'Cool', 'Cold'], def: 'Hot', tab: 'Advanced', edit: true },
        { k: 'httpsOnly', label: 'Require secure transfer for REST API operations', ...yes, def: true, tab: 'Advanced', edit: true },
        { k: 'allowBlobPublicAccess', label: 'Allow enabling anonymous access on individual containers', ...yes, def: false, tab: 'Advanced', edit: true },
        { k: 'allowSharedKeyAccess', label: 'Enable storage account key access', ...yes, def: true, tab: 'Advanced', edit: true },
        { k: 'minimumTlsVersion', label: 'Minimum TLS version', kind: 'select', options: ['TLS1_2'], def: 'TLS1_2', tab: 'Advanced', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'EnabledFromSelectedNetworks', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
        { k: 'blobVersioning', label: 'Enable versioning for blobs', ...yes, def: false, tab: 'Data protection', edit: true },
        { k: 'blobSoftDeleteDays', label: 'Soft delete for blobs (days, 0 = disabled)', kind: 'number', min: 0, max: 365, def: 7, tab: 'Data protection', edit: true },
        { k: 'containerSoftDeleteDays', label: 'Soft delete for containers (days, 0 = disabled)', kind: 'number', min: 0, max: 365, def: 7, tab: 'Data protection', edit: true },
        { k: 'shareSoftDeleteDays', label: 'Soft delete for file shares (days, 0 = disabled)', kind: 'number', min: 0, max: 365, def: 7, tab: 'Data protection', edit: true },
      ],
      children: {
        containers: { label: 'Containers', singular: 'container', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text', re: /^[a-z0-9](?!.*--)[a-z0-9-]{1,61}[a-z0-9]$/, msg: 'Container names: 3–63 lowercase letters, numbers and hyphens.' },
          { k: 'publicAccess', label: 'Anonymous access level', kind: 'select', options: ['None', 'Blob', 'Container'], def: 'None' },
        ] },
        fileShares: { label: 'File shares', singular: 'file share', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text', re: /^[a-z0-9](?!.*--)[a-z0-9-]{1,61}[a-z0-9]$/, msg: 'Share names: 3–63 lowercase letters, numbers and hyphens.' },
          { k: 'tier', label: 'Access tier', kind: 'select', options: ['TransactionOptimized', 'Hot', 'Cool', 'Premium'], def: 'TransactionOptimized' },
          { k: 'quotaGiB', label: 'Quota (GiB)', kind: 'number', min: 1, max: 102400, def: 1024 },
        ] },
        lifecycleRules: { label: 'Lifecycle management', singular: 'rule', key: 'name', fields: [
          { k: 'name', label: 'Rule name', kind: 'text' },
          { k: 'prefix', label: 'Blob prefix filter (container/path, empty = all)', kind: 'text', def: '' },
          { k: 'coolAfterDays', label: 'Move to cool after days since last modification (0 = no)', kind: 'number', min: 0, def: 0 },
          { k: 'coldAfterDays', label: 'Move to cold after days (0 = no)', kind: 'number', min: 0, def: 0 },
          { k: 'archiveAfterDays', label: 'Move to archive after days (0 = no)', kind: 'number', min: 0, def: 0 },
          { k: 'deleteAfterDays', label: 'Delete the blob after days (0 = no)', kind: 'number', min: 0, def: 0 },
        ] },
        networkRules: { label: 'Firewall and virtual networks', singular: 'network rule', key: 'name', fields: [
          { k: 'name', label: 'Rule name', kind: 'text' },
          { k: 'type', label: 'Type', kind: 'select', options: ['VirtualNetwork', 'IPAddress'], def: 'VirtualNetwork' },
          { k: 'vnet', label: 'Virtual network (for VirtualNetwork rules)', kind: 'ref', ref: 'vnet', optional: true },
          { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', optional: true },
          { k: 'ipRange', label: 'IP address or CIDR (for IPAddress rules)', kind: 'text', def: '' },
        ] },
      },
    },
    vnet: {
      label: 'Virtual network', plural: 'Virtual networks', category: 'Networking', provider: 'Microsoft.Network/virtualNetworks', icon: 'vnet',
      nameRule: { re: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}[A-Za-z0-9_]$/, msg: 'Name must be 2–64 characters: letters, numbers, underscores, periods or hyphens.' },
      fields: [
        { k: 'addressSpace', label: 'IPv4 address space (comma-separated CIDRs)', kind: 'cidrs', def: ['10.0.0.0/16'], tab: 'IP addresses', edit: true },
        { k: 'dnsServers', label: 'DNS servers (comma-separated IPs, empty = Azure-provided)', kind: 'ips', def: [], tab: 'IP addresses', edit: true },
        { k: 'ddosProtection', label: 'Azure DDoS Network Protection', ...yes, def: false, tab: 'Security', edit: true },
      ],
      children: {
        subnets: { label: 'Subnets', singular: 'subnet', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'prefix', label: 'Subnet address range (CIDR)', kind: 'cidr' },
          { k: 'privateSubnet', label: 'Private subnet (no default outbound access)', ...yes, def: true },
          { k: 'nsg', label: 'Network security group', kind: 'ref', ref: 'nsg', optional: true },
          { k: 'routeTable', label: 'Route table', kind: 'ref', ref: 'routeTable', optional: true },
          { k: 'natGateway', label: 'NAT gateway', kind: 'ref', ref: 'natGateway', optional: true },
          { k: 'serviceEndpoints', label: 'Service endpoints', kind: 'multi', options: ['Microsoft.Storage', 'Microsoft.Sql', 'Microsoft.KeyVault', 'Microsoft.Web', 'Microsoft.ContainerRegistry', 'Microsoft.AzureCosmosDB', 'Microsoft.ServiceBus', 'Microsoft.EventHub'], def: [] },
          { k: 'delegation', label: 'Subnet delegation', kind: 'select', options: ['None', 'Microsoft.Web/serverFarms', 'Microsoft.ContainerInstance/containerGroups', 'Microsoft.App/environments', 'Microsoft.Sql/managedInstances'], def: 'None' },
        ] },
        peerings: { label: 'Peerings', singular: 'peering', key: 'name', fields: [
          { k: 'name', label: 'Peering link name', kind: 'text' },
          { k: 'remoteVnet', label: 'Remote virtual network', kind: 'ref', ref: 'vnet' },
          { k: 'allowVnetAccess', label: 'Allow access to the remote virtual network', ...yes, def: true },
          { k: 'allowForwardedTraffic', label: 'Allow forwarded traffic from the remote virtual network', ...yes, def: false },
          { k: 'allowGatewayTransit', label: 'Allow gateway or route server in this network to forward traffic to the remote network', ...yes, def: false },
          { k: 'useRemoteGateways', label: 'Use the remote network\'s gateway or route server', ...yes, def: false },
        ] },
      },
    },
    nsg: {
      label: 'Network security group', plural: 'Network security groups', category: 'Networking', provider: 'Microsoft.Network/networkSecurityGroups', icon: 'shield',
      fields: [],
      children: {
        rules: { label: 'Security rules', singular: 'security rule', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'priority', label: 'Priority (100–4096)', kind: 'number', min: 100, max: 4096, def: 100 },
          { k: 'direction', label: 'Direction', kind: 'select', options: ['Inbound', 'Outbound'], def: 'Inbound' },
          { k: 'access', label: 'Action', kind: 'select', options: ['Allow', 'Deny'], def: 'Allow' },
          { k: 'protocol', label: 'Protocol', kind: 'select', options: ['Any', 'TCP', 'UDP', 'ICMP'], def: 'TCP' },
          { k: 'source', label: 'Source (Any, IP/CIDR or service tag)', kind: 'text', def: 'Any' },
          { k: 'sourcePorts', label: 'Source port ranges', kind: 'text', def: '*' },
          { k: 'destination', label: 'Destination (Any, IP/CIDR or service tag)', kind: 'text', def: 'Any' },
          { k: 'destinationPorts', label: 'Destination port ranges (e.g. 443 or 80,443 or 1000-2000)', kind: 'text', def: '*' },
        ] },
      },
    },
    publicIp: {
      label: 'Public IP address', plural: 'Public IP addresses', category: 'Networking', provider: 'Microsoft.Network/publicIPAddresses', icon: 'ip',
      fields: [
        { k: 'sku', label: 'SKU', kind: 'select', options: ['Standard'], def: 'Standard', tab: 'Basics', help: 'Basic SKU public IPs were retired on 30 September 2025.' },
        { k: 'tier', label: 'Tier', kind: 'select', options: ['Regional', 'Global'], def: 'Regional', tab: 'Basics' },
        { k: 'allocation', label: 'IP address assignment', kind: 'select', options: ['Static'], def: 'Static', tab: 'Basics' },
        { k: 'zones', label: 'Availability zone', kind: 'select', options: ['Zone-redundant', '1', '2', '3', 'No Zone'], def: 'Zone-redundant', tab: 'Basics' },
        { k: 'dnsLabel', label: 'DNS name label (optional)', kind: 'text', def: '', tab: 'Basics', edit: true },
      ],
    },
    routeTable: {
      label: 'Route table', plural: 'Route tables', category: 'Networking', provider: 'Microsoft.Network/routeTables', icon: 'route',
      fields: [{ k: 'propagateGatewayRoutes', label: 'Propagate gateway routes', ...yes, def: true, tab: 'Basics', edit: true }],
      children: {
        routes: { label: 'Routes', singular: 'route', key: 'name', fields: [
          { k: 'name', label: 'Route name', kind: 'text' },
          { k: 'addressPrefix', label: 'Destination IP addresses/CIDR ranges', kind: 'cidr' },
          { k: 'nextHopType', label: 'Next hop type', kind: 'select', options: ['VirtualAppliance', 'VirtualNetworkGateway', 'VnetLocal', 'Internet', 'None'], def: 'VirtualAppliance' },
          { k: 'nextHopIp', label: 'Next hop address (VirtualAppliance only)', kind: 'text', def: '' },
        ] },
      },
    },
    natGateway: {
      label: 'NAT gateway', plural: 'NAT gateways', category: 'Networking', provider: 'Microsoft.Network/natGateways', icon: 'nat',
      fields: [
        { k: 'idleTimeout', label: 'TCP idle timeout (minutes)', kind: 'number', min: 4, max: 120, def: 4, tab: 'Basics', edit: true },
        { k: 'publicIp', label: 'Public IP address', kind: 'ref', ref: 'publicIp', optional: true, tab: 'Outbound IP', edit: true },
      ],
    },
    loadBalancer: {
      label: 'Load balancer', plural: 'Load balancers', category: 'Networking', provider: 'Microsoft.Network/loadBalancers', icon: 'lb',
      fields: [
        { k: 'sku', label: 'SKU', kind: 'select', options: ['Standard', 'Gateway'], def: 'Standard', tab: 'Basics', help: 'Basic Load Balancer was retired on 30 September 2025.' },
        { k: 'type', label: 'Type', kind: 'select', options: ['Public', 'Internal'], def: 'Public', tab: 'Basics' },
        { k: 'tier', label: 'Tier', kind: 'select', options: ['Regional', 'Global'], def: 'Regional', tab: 'Basics' },
        { k: 'frontendPublicIp', label: 'Frontend public IP (Public type)', kind: 'ref', ref: 'publicIp', optional: true, tab: 'Frontend IP configuration' },
        { k: 'frontendVnet', label: 'Frontend virtual network (Internal type)', kind: 'ref', ref: 'vnet', optional: true, tab: 'Frontend IP configuration' },
        { k: 'frontendSubnet', label: 'Frontend subnet (Internal type)', kind: 'subnet', of: 'frontendVnet', optional: true, tab: 'Frontend IP configuration' },
      ],
      children: {
        backendPools: { label: 'Backend pools', singular: 'backend pool', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'vms', label: 'Virtual machines (comma-separated names)', kind: 'list', def: [] },
        ] },
        probes: { label: 'Health probes', singular: 'health probe', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'protocol', label: 'Protocol', kind: 'select', options: ['TCP', 'HTTP', 'HTTPS'], def: 'TCP' },
          { k: 'port', label: 'Port', kind: 'number', min: 1, max: 65535, def: 80 },
          { k: 'path', label: 'Path (HTTP/HTTPS)', kind: 'text', def: '/' },
          { k: 'interval', label: 'Interval (seconds)', kind: 'number', min: 5, max: 2147483646, def: 5 },
        ] },
        rules: { label: 'Load balancing rules', singular: 'load balancing rule', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'protocol', label: 'Protocol', kind: 'select', options: ['TCP', 'UDP', 'All'], def: 'TCP' },
          { k: 'frontendPort', label: 'Port', kind: 'number', min: 0, max: 65535, def: 80 },
          { k: 'backendPort', label: 'Backend port', kind: 'number', min: 0, max: 65535, def: 80 },
          { k: 'backendPool', label: 'Backend pool', kind: 'text' },
          { k: 'probe', label: 'Health probe', kind: 'text' },
          { k: 'sessionPersistence', label: 'Session persistence', kind: 'select', options: ['None', 'Client IP', 'Client IP and protocol'], def: 'None' },
          { k: 'floatingIp', label: 'Floating IP', ...yes, def: false },
        ] },
        inboundNatRules: { label: 'Inbound NAT rules', singular: 'inbound NAT rule', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'targetVm', label: 'Target virtual machine', kind: 'text' },
          { k: 'frontendPort', label: 'Frontend port', kind: 'number', min: 1, max: 65535, def: 50001 },
          { k: 'backendPort', label: 'Backend port', kind: 'number', min: 1, max: 65535, def: 22 },
          { k: 'protocol', label: 'Protocol', kind: 'select', options: ['TCP', 'UDP'], def: 'TCP' },
        ] },
      },
    },
    bastion: {
      label: 'Bastion', plural: 'Bastions', category: 'Networking', provider: 'Microsoft.Network/bastionHosts', icon: 'bastion',
      fields: [
        { k: 'sku', label: 'Tier', kind: 'select', options: ['Developer', 'Basic', 'Standard', 'Premium'], def: 'Basic', tab: 'Basics', edit: true },
        { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', tab: 'Basics' },
        { k: 'publicIp', label: 'Public IP address', kind: 'ref', ref: 'publicIp', optional: true, tab: 'Basics' },
        { k: 'scaleUnits', label: 'Instance count', kind: 'number', min: 2, max: 50, def: 2, tab: 'Advanced', edit: true },
        { k: 'nativeClient', label: 'Native client support', ...yes, def: false, tab: 'Advanced', edit: true },
      ],
    },
    privateDnsZone: {
      label: 'Private DNS zone', plural: 'Private DNS zones', category: 'Networking', provider: 'Microsoft.Network/privateDnsZones', icon: 'dns', global: true,
      nameRule: { re: /^([a-z0-9-]+\.)+[a-z0-9-]+$/i, msg: 'Enter a DNS zone name such as contoso.internal.' },
      fields: [],
      children: {
        vnetLinks: { label: 'Virtual network links', singular: 'virtual network link', key: 'name', fields: [
          { k: 'name', label: 'Link name', kind: 'text' },
          { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet' },
          { k: 'autoRegistration', label: 'Enable auto registration', ...yes, def: false },
        ] },
        records: { label: 'Record sets', singular: 'record set', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'type', label: 'Type', kind: 'select', options: ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'PTR'], def: 'A' },
          { k: 'ttl', label: 'TTL (seconds)', kind: 'number', min: 1, def: 3600 },
          { k: 'value', label: 'Value', kind: 'text' },
        ] },
      },
    },
    dnsZone: {
      label: 'DNS zone', plural: 'DNS zones', category: 'Networking', provider: 'Microsoft.Network/dnsZones', icon: 'dns', global: true,
      nameRule: { re: /^([a-z0-9-]+\.)+[a-z]{2,}$/i, msg: 'Enter a public DNS zone name such as contoso.com.' },
      fields: [],
      children: {
        records: { label: 'Record sets', singular: 'record set', key: 'name', fields: [
          { k: 'name', label: 'Name (@ for apex)', kind: 'text' },
          { k: 'type', label: 'Type', kind: 'select', options: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SRV', 'CAA'], def: 'A' },
          { k: 'ttl', label: 'TTL (seconds)', kind: 'number', min: 1, def: 3600 },
          { k: 'value', label: 'Value', kind: 'text' },
          { k: 'aliasTarget', label: 'Alias record set target resource (optional)', kind: 'text', def: '' },
        ] },
      },
    },
    vm: {
      label: 'Virtual machine', plural: 'Virtual machines', category: 'Compute', provider: 'Microsoft.Compute/virtualMachines', icon: 'vm',
      nameRule: { re: /^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/, msg: 'VM names: up to 64 characters, letters, numbers and hyphens (Windows computer names are limited to 15).' },
      fields: [
        { k: 'availabilityOption', label: 'Availability options', kind: 'select', options: ['No infrastructure redundancy required', 'Availability zone', 'Virtual machine scale set', 'Availability set'], def: 'No infrastructure redundancy required', tab: 'Basics' },
        { k: 'zone', label: 'Availability zone', kind: 'select', options: ['', '1', '2', '3'], def: '', tab: 'Basics' },
        { k: 'availabilitySet', label: 'Availability set', kind: 'ref', ref: 'availabilitySet', optional: true, tab: 'Basics' },
        { k: 'securityType', label: 'Security type', kind: 'select', options: ['Trusted launch virtual machines', 'Standard', 'Confidential virtual machines'], def: 'Trusted launch virtual machines', tab: 'Basics' },
        { k: 'image', label: 'Image', kind: 'select', options: VM_IMAGES, def: 'Ubuntu Server 24.04 LTS', tab: 'Basics' },
        { k: 'size', label: 'Size', kind: 'select', options: VM_SIZES, def: 'Standard_D2s_v5', tab: 'Basics', edit: true },
        { k: 'spot', label: 'Run with Azure Spot discount', ...yes, def: false, tab: 'Basics' },
        { k: 'adminUsername', label: 'Administrator username', kind: 'text', def: 'azureuser', tab: 'Basics' },
        { k: 'authType', label: 'Authentication type', kind: 'select', options: ['SSH public key', 'Password'], def: 'SSH public key', tab: 'Basics' },
        { k: 'publicInboundPorts', label: 'Public inbound ports', kind: 'select', options: ['None', 'Allow selected ports'], def: 'None', tab: 'Basics' },
        { k: 'inboundPorts', label: 'Select inbound ports', kind: 'multi', options: ['HTTP (80)', 'HTTPS (443)', 'SSH (22)', 'RDP (3389)'], def: [], tab: 'Basics' },
        { k: 'licenseType', label: 'Azure Hybrid Benefit (Windows Server licence)', kind: 'select', options: ['None', 'Windows_Server'], def: 'None', tab: 'Basics', edit: true },
        { k: 'osDiskType', label: 'OS disk type', kind: 'select', options: ['Premium_LRS', 'StandardSSD_LRS', 'Standard_LRS', 'Premium_ZRS', 'StandardSSD_ZRS'], def: 'Premium_LRS', tab: 'Disks' },
        { k: 'osDiskSizeGiB', label: 'OS disk size (GiB)', kind: 'number', min: 30, max: 4095, def: 30, tab: 'Disks' },
        { k: 'encryptionAtHost', label: 'Encryption at host', ...yes, def: false, tab: 'Disks', edit: true },
        { k: 'diskEncryptionSet', label: 'Key management', kind: 'select', options: ['Platform-managed key', 'Customer-managed key', 'Platform-managed and customer-managed keys'], def: 'Platform-managed key', tab: 'Disks' },
        { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', tab: 'Networking' },
        { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', tab: 'Networking' },
        { k: 'publicIp', label: 'Public IP', kind: 'ref', ref: 'publicIp', optional: true, tab: 'Networking' },
        { k: 'nicNsg', label: 'NIC network security group', kind: 'select', options: ['None', 'Basic', 'Advanced'], def: 'Basic', tab: 'Networking' },
        { k: 'nicNsgRef', label: 'Configure network security group (Advanced)', kind: 'ref', ref: 'nsg', optional: true, tab: 'Networking' },
        { k: 'acceleratedNetworking', label: 'Enable accelerated networking', ...yes, def: true, tab: 'Networking' },
        { k: 'loadBalancer', label: 'Place this VM behind an existing load balancer', kind: 'ref', ref: 'loadBalancer', optional: true, tab: 'Networking' },
        { k: 'systemAssignedIdentity', label: 'Enable system assigned managed identity', ...yes, def: false, tab: 'Management', edit: true },
        { k: 'entraLogin', label: 'Login with Microsoft Entra ID', ...yes, def: false, tab: 'Management', edit: true },
        { k: 'autoShutdown', label: 'Enable auto-shutdown', ...yes, def: false, tab: 'Management', edit: true },
        { k: 'autoShutdownTime', label: 'Shutdown time (HH:MM)', kind: 'text', def: '19:00', tab: 'Management', edit: true },
        { k: 'backup', label: 'Enable backup', ...yes, def: false, tab: 'Management' },
        { k: 'bootDiagnostics', label: 'Boot diagnostics', kind: 'select', options: ['Enable with managed storage account (recommended)', 'Enable with custom storage account', 'Disable'], def: 'Enable with managed storage account (recommended)', tab: 'Monitoring', edit: true },
        { k: 'patchOrchestration', label: 'Patch orchestration options', kind: 'select', options: ['Azure-orchestrated', 'Automatic by OS', 'Image default', 'Manual'], def: 'Image default', tab: 'Management', edit: true },
      ],
      runtime: { powerState: 'running' },
      children: {
        dataDisks: { label: 'Data disks', singular: 'data disk', key: 'name', fields: [
          { k: 'name', label: 'Disk name', kind: 'text' },
          { k: 'lun', label: 'LUN', kind: 'number', min: 0, max: 63, def: 0 },
          { k: 'sizeGiB', label: 'Size (GiB)', kind: 'number', min: 4, max: 32767, def: 128 },
          { k: 'sku', label: 'Storage type', kind: 'select', options: ['Premium_LRS', 'PremiumV2_LRS', 'StandardSSD_LRS', 'Standard_LRS', 'UltraSSD_LRS', 'Premium_ZRS', 'StandardSSD_ZRS'], def: 'Premium_LRS' },
          { k: 'caching', label: 'Host caching', kind: 'select', options: ['None', 'ReadOnly', 'ReadWrite'], def: 'ReadOnly' },
        ] },
        extensions: { label: 'Extensions + applications', singular: 'extension', key: 'name', fields: [
          { k: 'name', label: 'Extension', kind: 'select', options: ['AzureMonitorLinuxAgent', 'AzureMonitorWindowsAgent', 'CustomScript', 'DependencyAgent', 'AADSSHLoginForLinux', 'AADLoginForWindows', 'NetworkWatcherAgent'] },
          { k: 'settings', label: 'Settings (optional)', kind: 'text', def: '' },
        ] },
      },
    },
    availabilitySet: {
      label: 'Availability set', plural: 'Availability sets', category: 'Compute', provider: 'Microsoft.Compute/availabilitySets', icon: 'avset',
      fields: [
        { k: 'faultDomains', label: 'Fault domains', kind: 'number', min: 1, max: 3, def: 2, tab: 'Basics' },
        { k: 'updateDomains', label: 'Update domains', kind: 'number', min: 1, max: 20, def: 5, tab: 'Basics' },
      ],
    },
    vmss: {
      label: 'Virtual machine scale set', plural: 'Virtual machine scale sets', category: 'Compute', provider: 'Microsoft.Compute/virtualMachineScaleSets', icon: 'vmss',
      fields: [
        { k: 'orchestrationMode', label: 'Orchestration mode', kind: 'select', options: ['Flexible', 'Uniform'], def: 'Flexible', tab: 'Basics' },
        { k: 'zones', label: 'Availability zones', kind: 'multi', options: ['1', '2', '3'], def: [], tab: 'Basics' },
        { k: 'image', label: 'Image', kind: 'select', options: VM_IMAGES, def: 'Ubuntu Server 24.04 LTS', tab: 'Basics' },
        { k: 'size', label: 'Size', kind: 'select', options: VM_SIZES, def: 'Standard_D2s_v5', tab: 'Basics', edit: true },
        { k: 'instanceCount', label: 'Initial instance count', kind: 'number', min: 0, max: 1000, def: 2, tab: 'Scaling', edit: true },
        { k: 'scalingPolicy', label: 'Scaling policy', kind: 'select', options: ['Manual', 'Autoscaling'], def: 'Manual', tab: 'Scaling', edit: true },
        { k: 'minInstances', label: 'Minimum number of instances', kind: 'number', min: 0, max: 1000, def: 1, tab: 'Scaling', edit: true },
        { k: 'maxInstances', label: 'Maximum number of instances', kind: 'number', min: 1, max: 1000, def: 10, tab: 'Scaling', edit: true },
        { k: 'scaleOutCpu', label: 'Scale out when CPU % is above', kind: 'number', min: 1, max: 100, def: 75, tab: 'Scaling', edit: true },
        { k: 'scaleInCpu', label: 'Scale in when CPU % is below', kind: 'number', min: 0, max: 100, def: 25, tab: 'Scaling', edit: true },
        { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', tab: 'Networking' },
        { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', tab: 'Networking' },
        { k: 'loadBalancer', label: 'Load balancer', kind: 'ref', ref: 'loadBalancer', optional: true, tab: 'Networking' },
        { k: 'upgradePolicy', label: 'Upgrade policy', kind: 'select', options: ['Manual', 'Automatic', 'Rolling'], def: 'Manual', tab: 'Management', edit: true },
      ],
    },
    appServicePlan: {
      label: 'App Service plan', plural: 'App Service plans', category: 'Web', provider: 'Microsoft.Web/serverfarms', icon: 'plan',
      fields: [
        { k: 'os', label: 'Operating System', kind: 'select', options: ['Linux', 'Windows'], def: 'Linux', tab: 'Basics' },
        { k: 'sku', label: 'Pricing plan', kind: 'select', options: ['F1', 'B1', 'B2', 'S1', 'S2', 'P0v3', 'P1v3', 'P2v3', 'P1mv3', 'I1v2'], def: 'P0v3', tab: 'Basics', edit: true },
        { k: 'instances', label: 'Instance count', kind: 'number', min: 1, max: 30, def: 1, tab: 'Basics', edit: true },
        { k: 'zoneRedundant', label: 'Zone redundancy', ...yes, def: false, tab: 'Basics' },
        { k: 'autoscale', label: 'Scale-out method', kind: 'select', options: ['Manual', 'Automatic', 'Rules Based'], def: 'Manual', tab: 'Scale out', edit: true },
        { k: 'maxBurst', label: 'Maximum burst (automatic)', kind: 'number', min: 1, max: 30, def: 1, tab: 'Scale out', edit: true },
      ],
    },
    webApp: {
      label: 'Web App', plural: 'App Services', category: 'Web', provider: 'Microsoft.Web/sites', icon: 'web',
      nameRule: { re: /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/i, msg: 'App names: 2–60 characters, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'plan', label: 'App Service plan', kind: 'ref', ref: 'appServicePlan', tab: 'Basics' },
        { k: 'runtime', label: 'Runtime stack', kind: 'select', options: ['.NET 10 (LTS)', '.NET 8 (LTS)', '.NET 9 (STS)', 'Node 22 LTS', 'Python 3.12', 'Java 21', 'PHP 8.3'], def: '.NET 10 (LTS)', tab: 'Basics', edit: true },
        { k: 'httpsOnly', label: 'HTTPS Only', ...yes, def: true, tab: 'Configuration', edit: true },
        { k: 'alwaysOn', label: 'Always on', ...yes, def: false, tab: 'Configuration', edit: true },
        { k: 'minTlsVersion', label: 'Minimum inbound TLS version', kind: 'select', options: ['1.2', '1.3'], def: '1.2', tab: 'Configuration', edit: true },
        { k: 'ftpsState', label: 'FTP state', kind: 'select', options: ['All allowed', 'FTPS only', 'Disabled'], def: 'FTPS only', tab: 'Configuration', edit: true },
        { k: 'systemAssignedIdentity', label: 'System assigned managed identity', ...yes, def: false, tab: 'Identity', edit: true },
        { k: 'vnetIntegrationSubnet', label: 'Outbound virtual network integration (vnet/subnet)', kind: 'text', def: '', tab: 'Networking', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
        { k: 'appInsights', label: 'Enable Application Insights', ...yes, def: false, tab: 'Monitoring', edit: true },
      ],
      children: {
        slots: { label: 'Deployment slots', singular: 'deployment slot', key: 'name', fields: [
          { k: 'name', label: 'Slot name', kind: 'text' },
          { k: 'cloneFrom', label: 'Clone settings from', kind: 'select', options: ['Do not clone settings', 'production'], def: 'Do not clone settings' },
          { k: 'trafficPercent', label: 'Traffic %', kind: 'number', min: 0, max: 100, def: 0 },
        ] },
        appSettings: { label: 'Environment variables', singular: 'app setting', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'value', label: 'Value', kind: 'text' },
          { k: 'slotSetting', label: 'Deployment slot setting', ...yes, def: false },
        ] },
        customDomains: { label: 'Custom domains', singular: 'custom domain', key: 'name', fields: [
          { k: 'name', label: 'Domain', kind: 'text' },
          { k: 'tls', label: 'TLS/SSL binding', kind: 'select', options: ['None', 'App Service Managed Certificate', 'Imported certificate'], def: 'App Service Managed Certificate' },
        ] },
      },
    },
    containerInstance: {
      label: 'Container instance', plural: 'Container instances', category: 'Containers', provider: 'Microsoft.ContainerInstance/containerGroups', icon: 'container',
      fields: [
        { k: 'image', label: 'Image', kind: 'text', def: 'mcr.microsoft.com/azuredocs/aci-helloworld:latest', tab: 'Basics' },
        { k: 'os', label: 'OS type', kind: 'select', options: ['Linux', 'Windows'], def: 'Linux', tab: 'Basics' },
        { k: 'cpu', label: 'CPU cores', kind: 'number', min: 1, max: 4, def: 1, tab: 'Basics' },
        { k: 'memoryGb', label: 'Memory (GiB)', kind: 'number', min: 0.5, max: 16, def: 1.5, tab: 'Basics' },
        { k: 'networking', label: 'Networking type', kind: 'select', options: ['Public', 'Private', 'None'], def: 'Public', tab: 'Networking' },
        { k: 'dnsLabel', label: 'DNS name label', kind: 'text', def: '', tab: 'Networking' },
        { k: 'ports', label: 'Ports (comma-separated)', kind: 'list', def: ['80'], tab: 'Networking' },
        { k: 'restartPolicy', label: 'Restart policy', kind: 'select', options: ['Always', 'OnFailure', 'Never'], def: 'OnFailure', tab: 'Advanced' },
      ],
    },
    containerRegistry: {
      label: 'Container registry', plural: 'Container registries', category: 'Containers', provider: 'Microsoft.ContainerRegistry/registries', icon: 'registry',
      nameRule: { re: /^[a-zA-Z0-9]{5,50}$/, msg: 'Registry names: 5–50 alphanumeric characters.', globalUnique: true },
      fields: [
        { k: 'sku', label: 'Pricing plan', kind: 'select', options: ['Basic', 'Standard', 'Premium'], def: 'Standard', tab: 'Basics', edit: true },
        { k: 'adminUser', label: 'Admin user', ...yes, def: false, tab: 'Basics', edit: true },
        { k: 'zoneRedundancy', label: 'Zone redundancy (Premium)', ...yes, def: false, tab: 'Basics' },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
      ],
      children: {
        replications: { label: 'Geo-replications', singular: 'replication', key: 'name', fields: [
          { k: 'name', label: 'Location', kind: 'select', options: LOC_KEYS },
        ] },
      },
    },
    containerAppEnv: {
      label: 'Container Apps environment', plural: 'Container Apps environments', category: 'Containers', provider: 'Microsoft.App/managedEnvironments', icon: 'container',
      fields: [
        { k: 'plan', label: 'Environment type', kind: 'select', options: ['Workload profiles', 'Consumption only'], def: 'Workload profiles', tab: 'Basics' },
        { k: 'zoneRedundant', label: 'Zone redundancy', ...yes, def: false, tab: 'Basics' },
        { k: 'logAnalytics', label: 'Log Analytics workspace', kind: 'ref', ref: 'logAnalytics', optional: true, tab: 'Monitoring' },
      ],
    },
    containerApp: {
      label: 'Container App', plural: 'Container Apps', category: 'Containers', provider: 'Microsoft.App/containerApps', icon: 'container',
      fields: [
        { k: 'environment', label: 'Container Apps environment', kind: 'ref', ref: 'containerAppEnv', tab: 'Basics' },
        { k: 'image', label: 'Image', kind: 'text', def: 'mcr.microsoft.com/k8se/quickstart:latest', tab: 'Container' },
        { k: 'cpu', label: 'CPU cores', kind: 'select', options: ['0.25', '0.5', '0.75', '1', '1.5', '2'], def: '0.5', tab: 'Container', edit: true },
        { k: 'ingress', label: 'Ingress', kind: 'select', options: ['Disabled', 'Limited to Container Apps environment', 'Accepting traffic from anywhere'], def: 'Accepting traffic from anywhere', tab: 'Ingress', edit: true },
        { k: 'targetPort', label: 'Target port', kind: 'number', min: 1, max: 65535, def: 80, tab: 'Ingress', edit: true },
        { k: 'minReplicas', label: 'Min replicas', kind: 'number', min: 0, max: 1000, def: 0, tab: 'Scale', edit: true },
        { k: 'maxReplicas', label: 'Max replicas', kind: 'number', min: 1, max: 1000, def: 10, tab: 'Scale', edit: true },
        { k: 'revisionMode', label: 'Revision mode', kind: 'select', options: ['Single', 'Multiple'], def: 'Single', tab: 'Basics', edit: true },
      ],
    },
    keyVault: {
      label: 'Key vault', plural: 'Key vaults', category: 'Security', provider: 'Microsoft.KeyVault/vaults', icon: 'key',
      nameRule: { re: /^[a-zA-Z][a-zA-Z0-9-]{1,22}[a-zA-Z0-9]$/, msg: 'Key vault names: 3–24 characters, start with a letter, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'sku', label: 'Pricing tier', kind: 'select', options: ['Standard', 'Premium'], def: 'Standard', tab: 'Basics' },
        { k: 'softDeleteDays', label: 'Days to retain deleted vaults', kind: 'number', min: 7, max: 90, def: 90, tab: 'Basics' },
        { k: 'purgeProtection', label: 'Purge protection', ...yes, def: false, tab: 'Basics', edit: true },
        { k: 'permissionModel', label: 'Permission model', kind: 'select', options: ['Azure role-based access control', 'Vault access policy'], def: 'Azure role-based access control', tab: 'Access configuration', edit: true },
        { k: 'diskEncryption', label: 'Azure Disk Encryption for volume encryption', ...yes, def: false, tab: 'Access configuration', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['All networks', 'Selected networks', 'Disabled'], def: 'All networks', tab: 'Networking', edit: true },
      ],
      children: {
        secrets: { label: 'Secrets', singular: 'secret', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'value', label: 'Secret value', kind: 'text' },
          { k: 'expires', label: 'Expiration date (YYYY-MM-DD, optional)', kind: 'text', def: '' },
        ] },
        keys: { label: 'Keys', singular: 'key', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'type', label: 'Key type', kind: 'select', options: ['RSA', 'EC', 'RSA-HSM', 'EC-HSM'], def: 'RSA' },
          { k: 'size', label: 'RSA key size', kind: 'select', options: ['2048', '3072', '4096'], def: '2048' },
          { k: 'rotation', label: 'Automatic rotation (days, 0 = off)', kind: 'number', min: 0, def: 0 },
        ] },
      },
    },
    userAssignedIdentity: {
      label: 'User assigned managed identity', plural: 'Managed identities', category: 'Security', provider: 'Microsoft.ManagedIdentity/userAssignedIdentities', icon: 'id', fields: [],
    },
    logAnalytics: {
      label: 'Log Analytics workspace', plural: 'Log Analytics workspaces', category: 'Monitoring', provider: 'Microsoft.OperationalInsights/workspaces', icon: 'logs',
      nameRule: { re: /^[A-Za-z0-9][A-Za-z0-9-]{2,61}[A-Za-z0-9]$/, msg: 'Workspace names: 4–63 characters, letters, numbers and hyphens.' },
      fields: [
        { k: 'sku', label: 'Pricing tier', kind: 'select', options: ['PerGB2018', 'CapacityReservation'], def: 'PerGB2018', tab: 'Basics' },
        { k: 'retentionDays', label: 'Data retention (days)', kind: 'number', min: 30, max: 730, def: 30, tab: 'Usage and estimated costs', edit: true },
        { k: 'dailyCapGb', label: 'Daily cap (GB, 0 = off)', kind: 'number', min: 0, def: 0, tab: 'Usage and estimated costs', edit: true },
      ],
      children: {
        dataCollectionRules: { label: 'Data collection rules (linked)', singular: 'data collection rule', key: 'name', fields: [
          { k: 'name', label: 'Rule name', kind: 'text' },
          { k: 'platform', label: 'Platform type', kind: 'select', options: ['Windows', 'Linux', 'All'], def: 'All' },
          { k: 'dataSource', label: 'Data source', kind: 'select', options: ['Performance Counters', 'Windows Event Logs', 'Linux Syslog', 'Custom Text Logs'], def: 'Performance Counters' },
          { k: 'resources', label: 'Resources (VM names, comma-separated)', kind: 'list', def: [] },
        ] },
      },
    },
    actionGroup: {
      label: 'Action group', plural: 'Action groups', category: 'Monitoring', provider: 'Microsoft.Insights/actionGroups', icon: 'bell', global: true,
      fields: [{ k: 'shortName', label: 'Display name (max 12 characters)', kind: 'text', def: '', tab: 'Basics', max: 12 }],
      children: {
        receivers: { label: 'Notifications and actions', singular: 'receiver', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'type', label: 'Type', kind: 'select', options: ['Email', 'SMS', 'Azure app push', 'Voice', 'Email Azure Resource Manager role', 'Webhook', 'Azure Function', 'Logic app', 'Automation runbook', 'ITSM'], def: 'Email' },
          { k: 'value', label: 'Address / endpoint / role', kind: 'text' },
        ] },
      },
    },
    metricAlert: {
      label: 'Alert rule (metric)', plural: 'Alert rules', category: 'Monitoring', provider: 'Microsoft.Insights/metricAlerts', icon: 'bell', global: true,
      fields: [
        { k: 'targetType', label: 'Target resource type', kind: 'select', options: ['vm', 'storageAccount', 'webApp', 'appServicePlan', 'sqlDatabase', 'vmss'], def: 'vm', tab: 'Scope' },
        { k: 'target', label: 'Target resource name', kind: 'text', tab: 'Scope' },
        { k: 'signal', label: 'Signal name', kind: 'select', options: ['Percentage CPU', 'Available Memory Bytes', 'Disk Read Operations/Sec', 'Network In Total', 'Used capacity', 'Transactions', 'Http Server Errors', 'Response Time', 'DTU percentage'], def: 'Percentage CPU', tab: 'Condition' },
        { k: 'aggregation', label: 'Aggregation type', kind: 'select', options: ['Average', 'Maximum', 'Minimum', 'Total', 'Count'], def: 'Average', tab: 'Condition' },
        { k: 'operator', label: 'Operator', kind: 'select', options: ['Greater than', 'Greater than or equal to', 'Less than', 'Less than or equal to'], def: 'Greater than', tab: 'Condition' },
        { k: 'threshold', label: 'Threshold value', kind: 'number', def: 80, tab: 'Condition' },
        { k: 'window', label: 'Check every / lookback period', kind: 'select', options: ['1 minute / 5 minutes', '5 minutes / 15 minutes', '15 minutes / 1 hour', '1 hour / 6 hours'], def: '1 minute / 5 minutes', tab: 'Condition' },
        { k: 'actionGroup', label: 'Action group', kind: 'ref', ref: 'actionGroup', optional: true, tab: 'Actions' },
        { k: 'severity', label: 'Severity', kind: 'select', options: ['0 - Critical', '1 - Error', '2 - Warning', '3 - Informational', '4 - Verbose'], def: '3 - Informational', tab: 'Details' },
        { k: 'enabled', label: 'Enable upon creation', ...yes, def: true, tab: 'Details', edit: true },
      ],
    },
    alertProcessingRule: {
      label: 'Alert processing rule', plural: 'Alert processing rules', category: 'Monitoring', provider: 'Microsoft.AlertsManagement/actionRules', icon: 'bell', global: true,
      fields: [
        { k: 'scope', label: 'Scope (subscription, resource group name or resource name)', kind: 'text', tab: 'Scope' },
        { k: 'filterSeverity', label: 'Filter: alert severity (empty = all)', kind: 'multi', options: ['0 - Critical', '1 - Error', '2 - Warning', '3 - Informational', '4 - Verbose'], def: [], tab: 'Scope' },
        { k: 'ruleType', label: 'Rule type', kind: 'select', options: ['Suppress notifications', 'Apply action group'], def: 'Suppress notifications', tab: 'Rule settings' },
        { k: 'actionGroup', label: 'Action group (Apply action group)', kind: 'ref', ref: 'actionGroup', optional: true, tab: 'Rule settings' },
        { k: 'schedule', label: 'Apply the rule', kind: 'select', options: ['Always', 'At a specific time', 'Recurring'], def: 'Always', tab: 'Scheduling' },
        { k: 'scheduleDetail', label: 'Schedule details (e.g. Sat-Sun 00:00-23:59)', kind: 'text', def: '', tab: 'Scheduling' },
        { k: 'enabled', label: 'Enable rule upon creation', ...yes, def: true, tab: 'Details', edit: true },
      ],
    },
    recoveryVault: {
      label: 'Recovery Services vault', plural: 'Recovery Services vaults', category: 'Backup', provider: 'Microsoft.RecoveryServices/vaults', icon: 'backup',
      fields: [
        { k: 'storageRedundancy', label: 'Backup storage redundancy', kind: 'select', options: ['GeoRedundant', 'LocallyRedundant', 'ZoneRedundant'], def: 'GeoRedundant', tab: 'Properties', edit: true },
        { k: 'crossRegionRestore', label: 'Cross Region Restore', ...yes, def: false, tab: 'Properties', edit: true },
        { k: 'softDelete', label: 'Soft delete', kind: 'select', options: ['Enabled', 'Always-on (irreversible)', 'Disabled'], def: 'Enabled', tab: 'Properties', edit: true },
        { k: 'immutability', label: 'Immutable vault', kind: 'select', options: ['Disabled', 'Enabled', 'Enabled and locked'], def: 'Disabled', tab: 'Properties', edit: true },
      ],
      children: {
        policies: { label: 'Backup policies', singular: 'backup policy', key: 'name', fields: [
          { k: 'name', label: 'Policy name', kind: 'text' },
          { k: 'workload', label: 'Datasource type', kind: 'select', options: ['Azure Virtual Machine', 'Azure File Share', 'SQL Server in Azure VM', 'SAP HANA in Azure VM'], def: 'Azure Virtual Machine' },
          { k: 'policySubType', label: 'Policy sub type (VM)', kind: 'select', options: ['Enhanced', 'Standard'], def: 'Enhanced' },
          { k: 'frequency', label: 'Frequency', kind: 'select', options: ['Hourly', 'Daily', 'Weekly'], def: 'Daily' },
          { k: 'hourlyInterval', label: 'Hourly interval (hours, Hourly frequency only)', kind: 'select', options: ['4', '6', '8', '12'], def: '4' },
          { k: 'time', label: 'Time (HH:MM)', kind: 'text', def: '23:00' },
          { k: 'instantRestoreDays', label: 'Retain instant recovery snapshots for (days)', kind: 'number', min: 1, max: 30, def: 7 },
          { k: 'dailyRetentionDays', label: 'Retention of daily backup point (days)', kind: 'number', min: 1, max: 9999, def: 30 },
          { k: 'weeklyRetentionWeeks', label: 'Retention of weekly backup point (weeks, 0 = off)', kind: 'number', min: 0, max: 5163, def: 0 },
          { k: 'monthlyRetentionMonths', label: 'Retention of monthly backup point (months, 0 = off)', kind: 'number', min: 0, max: 1188, def: 0 },
          { k: 'yearlyRetentionYears', label: 'Retention of yearly backup point (years, 0 = off)', kind: 'number', min: 0, max: 99, def: 0 },
        ] },
        protectedItems: { label: 'Backup items', singular: 'backup item', key: 'name', fields: [
          { k: 'name', label: 'Protected resource name (VM, file share or database)', kind: 'text' },
          { k: 'workload', label: 'Datasource type', kind: 'select', options: ['Azure Virtual Machine', 'Azure File Share', 'SQL Server in Azure VM', 'SAP HANA in Azure VM'], def: 'Azure Virtual Machine' },
          { k: 'policy', label: 'Backup policy', kind: 'text' },
        ] },
        replicatedItems: { label: 'Replicated items (Site Recovery)', singular: 'replicated item', key: 'name', fields: [
          { k: 'name', label: 'Virtual machine', kind: 'text' },
          { k: 'targetRegion', label: 'Target region', kind: 'select', options: LOC_KEYS },
          { k: 'targetResourceGroup', label: 'Target resource group', kind: 'text', def: '' },
          { k: 'recoveryPointRetentionHours', label: 'Recovery point retention (hours)', kind: 'number', min: 0, max: 360, def: 24 },
          { k: 'appConsistentFrequencyHours', label: 'App-consistent snapshot frequency (hours, 0 = off)', kind: 'number', min: 0, max: 12, def: 4 },
        ] },
      },
    },
    backupVault: {
      label: 'Backup vault', plural: 'Backup vaults', category: 'Backup', provider: 'Microsoft.DataProtection/backupVaults', icon: 'backup',
      fields: [
        { k: 'storageRedundancy', label: 'Backup storage redundancy', kind: 'select', options: ['GeoRedundant', 'LocallyRedundant', 'ZoneRedundant'], def: 'GeoRedundant', tab: 'Basics' },
        { k: 'crossRegionRestore', label: 'Cross Region Restore', ...yes, def: false, tab: 'Basics', edit: true },
        { k: 'softDelete', label: 'Soft delete', kind: 'select', options: ['Enabled', 'Always-on (irreversible)', 'Disabled'], def: 'Enabled', tab: 'Vault properties', edit: true },
        { k: 'immutability', label: 'Immutable vault', kind: 'select', options: ['Disabled', 'Enabled', 'Enabled and locked'], def: 'Disabled', tab: 'Vault properties', edit: true },
      ],
      children: {
        policies: { label: 'Backup policies', singular: 'backup policy', key: 'name', fields: [
          { k: 'name', label: 'Policy name', kind: 'text' },
          { k: 'datasource', label: 'Datasource type', kind: 'select', options: ['Azure Blobs (Azure Storage)', 'Azure Disks', 'Azure Database for PostgreSQL flexible servers', 'Azure Kubernetes Service', 'Azure Data Lake Storage'], def: 'Azure Blobs (Azure Storage)' },
          { k: 'operationalRetentionDays', label: 'Operational backup retention (days, 0 = off)', kind: 'number', min: 0, max: 360, def: 30 },
          { k: 'vaultedRetentionDays', label: 'Vaulted backup retention (days, 0 = off)', kind: 'number', min: 0, max: 3650, def: 0 },
        ] },
        protectedItems: { label: 'Backup instances', singular: 'backup instance', key: 'name', fields: [
          { k: 'name', label: 'Protected resource name', kind: 'text' },
          { k: 'datasource', label: 'Datasource type', kind: 'select', options: ['Azure Blobs (Azure Storage)', 'Azure Disks', 'Azure Database for PostgreSQL flexible servers', 'Azure Kubernetes Service', 'Azure Data Lake Storage'], def: 'Azure Blobs (Azure Storage)' },
          { k: 'policy', label: 'Backup policy', kind: 'text' },
        ] },
      },
    },
    sqlServer: {
      label: 'SQL server (logical)', plural: 'SQL servers', category: 'Databases', provider: 'Microsoft.Sql/servers', icon: 'sql',
      nameRule: { re: /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/, msg: 'Server names: lowercase letters, numbers and hyphens, 1–63 characters.', globalUnique: true },
      fields: [
        { k: 'authentication', label: 'Authentication method', kind: 'select', options: ['Use Microsoft Entra-only authentication', 'Use both SQL and Microsoft Entra authentication', 'Use SQL authentication'], def: 'Use Microsoft Entra-only authentication', tab: 'Basics', edit: true },
        { k: 'entraAdmin', label: 'Microsoft Entra admin (user or group)', kind: 'text', def: '', tab: 'Basics', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Disabled', 'Selected networks'], def: 'Disabled', tab: 'Networking', edit: true },
        { k: 'allowAzureServices', label: 'Allow Azure services and resources to access this server', ...yes, def: false, tab: 'Networking', edit: true },
        { k: 'minimumTls', label: 'Minimum TLS version', kind: 'select', options: ['1.2', '1.3'], def: '1.2', tab: 'Networking', edit: true },
      ],
      children: {
        firewallRules: { label: 'Firewall rules', singular: 'firewall rule', key: 'name', fields: [
          { k: 'name', label: 'Rule name', kind: 'text' },
          { k: 'startIp', label: 'Start IP', kind: 'text' },
          { k: 'endIp', label: 'End IP', kind: 'text' },
        ] },
        failoverGroups: { label: 'Failover groups', singular: 'failover group', key: 'name', fields: [
          { k: 'name', label: 'Failover group name', kind: 'text' },
          { k: 'partnerServer', label: 'Secondary server', kind: 'text' },
          { k: 'databases', label: 'Databases (comma-separated)', kind: 'list', def: [] },
          { k: 'failoverPolicy', label: 'Read/write failover policy', kind: 'select', options: ['Automatic', 'Manual'], def: 'Automatic' },
          { k: 'gracePeriodHours', label: 'Read/write grace period (hours)', kind: 'number', min: 1, def: 1 },
        ] },
      },
    },
    sqlDatabase: {
      label: 'SQL database', plural: 'SQL databases', category: 'Databases', provider: 'Microsoft.Sql/servers/databases', icon: 'sql',
      fields: [
        { k: 'server', label: 'Server', kind: 'ref', ref: 'sqlServer', tab: 'Basics' },
        { k: 'elasticPool', label: 'Want to use SQL elastic pool?', ...yes, def: false, tab: 'Basics' },
        { k: 'sku', label: 'Compute + storage', kind: 'select', options: ['Basic', 'S0', 'S1', 'S3', 'P1', 'GP_Gen5_2', 'GP_S_Gen5_1 (serverless)', 'GP_S_Gen5_2 (serverless)', 'BC_Gen5_2', 'HS_Gen5_2 (Hyperscale)', 'HS_S_Gen5_2 (Hyperscale serverless)'], def: 'GP_S_Gen5_1 (serverless)', tab: 'Basics', edit: true },
        { k: 'zoneRedundant', label: 'Zone redundancy', ...yes, def: false, tab: 'Basics', edit: true },
        { k: 'backupRedundancy', label: 'Backup storage redundancy', kind: 'select', options: ['Locally-redundant', 'Zone-redundant', 'Geo-redundant', 'Geo-zone-redundant'], def: 'Geo-redundant', tab: 'Basics', edit: true },
        { k: 'pitrDays', label: 'Point-in-time restore retention (days)', kind: 'number', min: 1, max: 35, def: 7, tab: 'Backups', edit: true },
        { k: 'ltrWeeklyWeeks', label: 'Long-term retention: weekly backups (weeks, 0 = off)', kind: 'number', min: 0, max: 520, def: 0, tab: 'Backups', edit: true },
        { k: 'ltrMonthlyMonths', label: 'Long-term retention: monthly backups (months, 0 = off)', kind: 'number', min: 0, max: 120, def: 0, tab: 'Backups', edit: true },
        { k: 'ltrYearlyYears', label: 'Long-term retention: yearly backups (years, 0 = off)', kind: 'number', min: 0, max: 10, def: 0, tab: 'Backups', edit: true },
        { k: 'tde', label: 'Transparent data encryption', ...yes, def: true, tab: 'Security', edit: true },
        { k: 'geoReplicaServer', label: 'Active geo-replication secondary server (optional)', kind: 'text', def: '', tab: 'Replicas', edit: true },
      ],
    },
    cosmosAccount: {
      label: 'Azure Cosmos DB account', plural: 'Azure Cosmos DB accounts', category: 'Databases', provider: 'Microsoft.DocumentDB/databaseAccounts', icon: 'cosmos',
      nameRule: { re: /^[a-z0-9][a-z0-9-]{1,42}[a-z0-9]$/, msg: 'Account names: 3–44 lowercase letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'api', label: 'API', kind: 'select', options: ['NoSQL', 'MongoDB (RU)', 'Cassandra', 'Table', 'Gremlin', 'PostgreSQL'], def: 'NoSQL', tab: 'Basics' },
        { k: 'capacityMode', label: 'Capacity mode', kind: 'select', options: ['Provisioned throughput', 'Serverless'], def: 'Provisioned throughput', tab: 'Basics' },
        { k: 'availabilityZones', label: 'Availability zones', ...yes, def: false, tab: 'Basics' },
        { k: 'consistency', label: 'Default consistency', kind: 'select', options: ['Strong', 'Bounded staleness', 'Session', 'Consistent prefix', 'Eventual'], def: 'Session', tab: 'Basics', edit: true },
        { k: 'multiRegionWrites', label: 'Multi-region writes', ...yes, def: false, tab: 'Global distribution', edit: true },
        { k: 'serviceManagedFailover', label: 'Service-managed failover', ...yes, def: true, tab: 'Global distribution', edit: true },
        { k: 'backupPolicy', label: 'Backup policy', kind: 'select', options: ['Continuous (7 days)', 'Continuous (30 days)', 'Periodic'], def: 'Continuous (7 days)', tab: 'Backup Policy', edit: true },
        { k: 'backupRedundancy', label: 'Backup storage redundancy (periodic)', kind: 'select', options: ['Geo-redundant', 'Zone-redundant', 'Locally-redundant'], def: 'Geo-redundant', tab: 'Backup Policy' },
      ],
      children: {
        regions: { label: 'Replicate data globally', singular: 'region', key: 'name', fields: [
          { k: 'name', label: 'Region', kind: 'select', options: LOC_KEYS },
          { k: 'failoverPriority', label: 'Failover priority', kind: 'number', min: 1, def: 1 },
        ] },
      },
    },
    frontDoor: {
      label: 'Front Door profile', plural: 'Front Door and CDN profiles', category: 'Networking', provider: 'Microsoft.Cdn/profiles', icon: 'globe', global: true,
      fields: [
        { k: 'tier', label: 'Tier', kind: 'select', options: ['Standard', 'Premium'], def: 'Standard', tab: 'Basics', edit: true },
        { k: 'endpoint', label: 'Endpoint name', kind: 'text', def: '', tab: 'Basics' },
        { k: 'wafPolicy', label: 'WAF policy name (optional)', kind: 'text', def: '', tab: 'Security', edit: true },
        { k: 'wafMode', label: 'WAF policy mode', kind: 'select', options: ['Prevention', 'Detection'], def: 'Prevention', tab: 'Security', edit: true },
        { k: 'caching', label: 'Enable caching', ...yes, def: false, tab: 'Basics', edit: true },
      ],
      children: {
        origins: { label: 'Origins', singular: 'origin', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'hostName', label: 'Origin host name', kind: 'text' },
          { k: 'priority', label: 'Priority', kind: 'number', min: 1, max: 5, def: 1 },
          { k: 'weight', label: 'Weight', kind: 'number', min: 1, max: 1000, def: 1000 },
          { k: 'privateLink', label: 'Enable private link service', ...yes, def: false },
        ] },
      },
    },
    trafficManager: {
      label: 'Traffic Manager profile', plural: 'Traffic Manager profiles', category: 'Networking', provider: 'Microsoft.Network/trafficManagerProfiles', icon: 'globe', global: true,
      fields: [
        { k: 'routingMethod', label: 'Routing method', kind: 'select', options: ['Performance', 'Weighted', 'Priority', 'Geographic', 'MultiValue', 'Subnet'], def: 'Performance', tab: 'Basics', edit: true },
        { k: 'ttl', label: 'DNS time to live (seconds)', kind: 'number', min: 0, max: 2147483647, def: 60, tab: 'Configuration', edit: true },
      ],
      children: {
        endpoints: { label: 'Endpoints', singular: 'endpoint', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'type', label: 'Type', kind: 'select', options: ['Azure endpoint', 'External endpoint', 'Nested endpoint'], def: 'Azure endpoint' },
          { k: 'target', label: 'Target resource / FQDN', kind: 'text' },
          { k: 'priority', label: 'Priority', kind: 'number', min: 1, max: 1000, def: 1 },
          { k: 'weight', label: 'Weight', kind: 'number', min: 1, max: 1000, def: 1 },
        ] },
      },
    },
    budget: {
      label: 'Budget', plural: 'Budgets', category: 'Management', provider: 'Microsoft.Consumption/budgets', icon: 'money', global: true,
      fields: [
        { k: 'scope', label: 'Scope (subscription or resource group name)', kind: 'text', def: 'subscription', tab: 'Basics' },
        { k: 'amount', label: 'Amount (USD)', kind: 'number', min: 1, def: 1000, tab: 'Basics', edit: true },
        { k: 'resetPeriod', label: 'Reset period', kind: 'select', options: ['Monthly', 'Quarterly', 'Annually', 'BillingMonth', 'BillingQuarter', 'BillingAnnual'], def: 'Monthly', tab: 'Basics' },
        { k: 'alertPercent', label: 'Alert condition: % of budget (actual)', kind: 'number', min: 1, max: 1000, def: 80, tab: 'Alerts', edit: true },
        { k: 'alertEmails', label: 'Alert recipients (e-mails, comma-separated)', kind: 'list', def: [], tab: 'Alerts', edit: true },
        { k: 'actionGroup', label: 'Action group', kind: 'ref', ref: 'actionGroup', optional: true, tab: 'Alerts', edit: true },
      ],
    },
  };
  // ---- added for AZ-104 labs 5–7 (additive): storage data protection, containers/compute, load balancing & hybrid ----
  (function extendTypesAz104b() {
    const sa = T.storageAccount;
    sa.fields.push(
      { k: 'changeFeed', label: 'Enable blob change feed', ...yes, def: false, tab: 'Data protection', edit: true },
      { k: 'pointInTimeRestoreDays', label: 'Point-in-time restore for containers (days, 0 = disabled; less than the blob soft delete days)', kind: 'number', min: 0, max: 364, def: 0, tab: 'Data protection', edit: true },
      { k: 'sasExpirationPeriod', label: 'SAS expiration policy: recommended upper limit (DD.HH:MM:SS, empty = none)', kind: 'text', def: '', tab: 'Advanced', edit: true },
      { k: 'keyExpirationDays', label: 'Key expiration policy: remind to rotate access keys after (days, 0 = none)', kind: 'number', min: 0, max: 365, def: 0, tab: 'Advanced', edit: true });
    sa.children.containers.fields.push(
      { k: 'immutabilityDays', label: 'Time-based retention policy (days, 0 = none)', kind: 'number', min: 0, max: 146000, def: 0 },
      { k: 'allowProtectedAppendWrites', label: 'Allow protected append writes (append blobs)', ...yes, def: false },
      { k: 'immutabilityState', label: 'Immutability policy state', kind: 'select', options: ['None', 'Unlocked', 'Locked'], def: 'None' },
      { k: 'defaultEncryptionScope', label: 'Default encryption scope (set at creation)', kind: 'text', def: '$account-encryption-key' },
      { k: 'denyEncryptionScopeOverride', label: 'Use this encryption scope for all blobs in the container', ...yes, def: false });
    T.dnsZone.children.records.fields.find(f => f.k === 'value').def = ''; // alias record sets have no value (checked in extChildRules)
    sa.children.fileShares.fields.push({ k: 'snapshots', label: 'Snapshots', kind: 'list', def: [], readOnly: true });
    sa.children.fileShares.actions = [{ id: 'snapshot', label: 'Create snapshot' }];
    sa.children.lifecycleRules.fields.push({ k: 'deleteVersionsAfterDays', label: 'Delete previous versions after days since creation (0 = no)', kind: 'number', min: 0, def: 0 });
    sa.children.accessPolicies = { label: 'Stored access policies', singular: 'stored access policy', key: 'name', fields: [
      { k: 'name', label: 'Identifier', kind: 'text' },
      { k: 'container', label: 'Container', kind: 'text' },
      { k: 'permissions', label: 'Permissions (letters from racwdxyltfmei, e.g. rl = read + list)', kind: 'text' },
      { k: 'start', label: 'Start time (UTC, YYYY-MM-DDTHH:MM:SSZ, optional)', kind: 'text', def: '' },
      { k: 'expiry', label: 'Expiry time (UTC, YYYY-MM-DDTHH:MM:SSZ)', kind: 'text' },
    ] };
    sa.children.encryptionScopes = { label: 'Encryption scopes', singular: 'encryption scope', key: 'name', fields: [
      { k: 'name', label: 'Encryption scope name', kind: 'text', re: /^[a-z0-9]{3,63}$/i, msg: 'Encryption scope names: 3–63 letters and numbers.' },
      { k: 'keySource', label: 'Encryption type', kind: 'select', options: ['Microsoft.Storage', 'Microsoft.KeyVault'], labels: { 'Microsoft.Storage': 'Microsoft-managed keys', 'Microsoft.KeyVault': 'Customer-managed keys' }, def: 'Microsoft.Storage' },
      { k: 'keyUri', label: 'Key URI (customer-managed keys)', kind: 'text', def: '' },
      { k: 'infrastructureEncryption', label: 'Infrastructure encryption', ...yes, def: false },
    ] };
    T.vm.children.extensions.fields.push({ k: 'publisher', label: 'Publisher (optional)', kind: 'text', def: '' });
    T.containerRegistry.children.repositories = { label: 'Repositories', singular: 'imported image', key: 'name', fields: [
      { k: 'name', label: 'Repository (e.g. orders-api)', kind: 'text', re: /^[a-z0-9]+([._/-][a-z0-9]+)*$/, msg: 'Repository names: lowercase letters, numbers, ., _, - and /.' },
      { k: 'tags', label: 'Tags (comma-separated)', kind: 'list', def: ['latest'] },
      { k: 'source', label: 'Import from source image (e.g. mcr.microsoft.com/azuredocs/aci-helloworld:latest)', kind: 'text', def: '' },
    ] };
    T.containerInstance.fields.push(
      { k: 'identity', label: 'User assigned managed identity', kind: 'ref', ref: 'userAssignedIdentity', optional: true, tab: 'Advanced' },
      { k: 'registryIdentity', label: 'Image registry authentication: managed identity', kind: 'ref', ref: 'userAssignedIdentity', optional: true, tab: 'Basics' });
    T.containerApp.fields.push(
      { k: 'registryIdentity', label: 'Registry authentication: managed identity', kind: 'ref', ref: 'userAssignedIdentity', optional: true, tab: 'Container' },
      { k: 'scaleRuleType', label: 'Scale rule type', kind: 'select', options: ['None', 'http', 'tcp', 'cpu', 'memory', 'azure-queue', 'custom'], def: 'None', tab: 'Scale', edit: true },
      { k: 'scaleRuleHttpConcurrency', label: 'HTTP scale rule: concurrent requests per replica', kind: 'number', min: 1, max: 10000, def: 10, tab: 'Scale', edit: true });
    const lb = T.loadBalancer;
    lb.fields.push({ k: 'frontendName', label: 'Frontend IP configuration name', kind: 'text', def: 'LoadBalancerFrontEnd', tab: 'Frontend IP configuration' });
    lb.children.rules.fields.push(
      { k: 'idleTimeout', label: 'Idle timeout (minutes)', kind: 'number', min: 4, max: 100, def: 4 },
      { k: 'disableOutboundSnat', label: 'Outbound SNAT: use outbound rules (disable default SNAT)', ...yes, def: false });
    lb.children.outboundRules = { label: 'Outbound rules', singular: 'outbound rule', key: 'name', fields: [
      { k: 'name', label: 'Name', kind: 'text' },
      { k: 'backendPool', label: 'Backend pool', kind: 'text' },
      { k: 'protocol', label: 'Protocol', kind: 'select', options: ['All', 'TCP', 'UDP'], def: 'All' },
      { k: 'idleTimeout', label: 'Idle timeout (minutes)', kind: 'number', min: 4, max: 120, def: 4 },
      { k: 'allocatedPorts', label: 'Ports per instance (0 = default allocation)', kind: 'number', min: 0, max: 64000, def: 0 },
    ] };
    Object.assign(T, {
      privateEndpoint: {
        label: 'Private endpoint', plural: 'Private endpoints', category: 'Networking', provider: 'Microsoft.Network/privateEndpoints', icon: 'pe',
        fields: [
          { k: 'targetType', label: 'Resource type', kind: 'select', options: ['storageAccount', 'keyVault', 'containerRegistry', 'sqlServer', 'webApp', 'cosmosAccount'], labels: { storageAccount: 'Microsoft.Storage/storageAccounts', keyVault: 'Microsoft.KeyVault/vaults', containerRegistry: 'Microsoft.ContainerRegistry/registries', sqlServer: 'Microsoft.Sql/servers', webApp: 'Microsoft.Web/sites', cosmosAccount: 'Microsoft.DocumentDB/databaseAccounts' }, def: 'storageAccount', tab: 'Resource' },
          { k: 'target', label: 'Resource (name)', kind: 'text', tab: 'Resource' },
          { k: 'groupId', label: 'Target sub-resource', kind: 'select', options: ['blob', 'file', 'queue', 'table', 'dfs', 'web', 'vault', 'registry', 'sqlServer', 'sites', 'Sql'], def: 'blob', tab: 'Resource' },
          { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', tab: 'Virtual Network' },
          { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', tab: 'Virtual Network' },
          { k: 'privateDnsZone', label: 'Integrate with private DNS zone (DNS zone group)', kind: 'ref', ref: 'privateDnsZone', optional: true, tab: 'DNS', edit: true },
        ],
      },
      snapshot: {
        label: 'Snapshot', plural: 'Snapshots', category: 'Compute', provider: 'Microsoft.Compute/snapshots', icon: 'snapshot',
        nameRule: { re: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,78}[A-Za-z0-9_]$/, msg: 'Snapshot names: 1–80 letters, numbers, underscores, periods or hyphens.' },
        fields: [
          { k: 'sourceDisk', label: 'Source disk (managed disk name, e.g. vm1-data or vm1_OsDisk)', kind: 'text', tab: 'Basics' },
          { k: 'incremental', label: 'Snapshot type: incremental', ...yes, def: true, tab: 'Basics', help: 'Incremental snapshots store only the changes since the last snapshot and are always on Standard HDD storage.' },
          { k: 'sku', label: 'Storage type', kind: 'select', options: ['Standard_LRS', 'Standard_ZRS', 'Premium_LRS'], def: 'Standard_LRS', tab: 'Basics' },
          { k: 'sizeGiB', label: 'Size (GiB, from the source disk)', kind: 'number', min: 0, def: 0, tab: 'Basics' },
        ],
      },
      vnetGateway: {
        label: 'Virtual network gateway', plural: 'Virtual network gateways', category: 'Networking', provider: 'Microsoft.Network/virtualNetworkGateways', icon: 'gateway',
        fields: [
          { k: 'gatewayType', label: 'Gateway type', kind: 'select', options: ['Vpn', 'ExpressRoute'], def: 'Vpn', tab: 'Basics' },
          { k: 'vpnType', label: 'VPN type', kind: 'select', options: ['RouteBased', 'PolicyBased'], def: 'RouteBased', tab: 'Basics' },
          { k: 'sku', label: 'SKU', kind: 'select', options: ['VpnGw1AZ', 'VpnGw2AZ', 'VpnGw3AZ', 'VpnGw4AZ', 'VpnGw5AZ', 'Basic', 'ErGw1AZ', 'ErGw2AZ', 'ErGw3AZ', 'ErGwScale'], def: 'VpnGw1AZ', tab: 'Basics', edit: true, help: 'Non-AZ VPN SKUs (VpnGw1–5) can no longer be created; existing ones are migrated to the AZ SKUs.' },
          { k: 'generation', label: 'Generation', kind: 'select', options: ['Generation1', 'Generation2'], def: 'Generation2', tab: 'Basics' },
          { k: 'vnet', label: 'Virtual network (must contain GatewaySubnet)', kind: 'ref', ref: 'vnet', tab: 'Basics' },
          { k: 'publicIp', label: 'Public IP address', kind: 'ref', ref: 'publicIp', tab: 'Basics' },
          { k: 'activeActive', label: 'Enable active-active mode', ...yes, def: false, tab: 'Basics' },
          { k: 'bgp', label: 'Configure BGP', ...yes, def: false, tab: 'Basics', edit: true },
          { k: 'asn', label: 'Autonomous system number (ASN)', kind: 'number', min: 1, max: 4294967295, def: 65515, tab: 'Basics', edit: true },
        ],
      },
      localNetworkGateway: {
        label: 'Local network gateway', plural: 'Local network gateways', category: 'Networking', provider: 'Microsoft.Network/localNetworkGateways', icon: 'lgw',
        fields: [
          { k: 'gatewayIp', label: 'IP address of the on-premises VPN device', kind: 'text', tab: 'Basics', edit: true },
          { k: 'addressPrefixes', label: 'Address space(s) of the on-premises network (comma-separated CIDRs)', kind: 'cidrs', def: [], tab: 'Basics', edit: true },
        ],
      },
      vpnConnection: {
        label: 'Connection', plural: 'Connections', category: 'Networking', provider: 'Microsoft.Network/connections', icon: 'conn',
        fields: [
          { k: 'connectionType', label: 'Connection type', kind: 'select', options: ['IPsec', 'Vnet2Vnet', 'ExpressRoute'], labels: { IPsec: 'Site-to-site (IPsec)', Vnet2Vnet: 'VNet-to-VNet', ExpressRoute: 'ExpressRoute' }, def: 'IPsec', tab: 'Basics' },
          { k: 'vnetGateway', label: 'Virtual network gateway', kind: 'ref', ref: 'vnetGateway', tab: 'Settings' },
          { k: 'localGateway', label: 'Local network gateway', kind: 'ref', ref: 'localNetworkGateway', optional: true, tab: 'Settings' },
          { k: 'sharedKey', label: 'Shared key (PSK)', kind: 'text', def: '', tab: 'Settings', edit: true },
          { k: 'ikeProtocol', label: 'IKE protocol', kind: 'select', options: ['IKEv2', 'IKEv1'], def: 'IKEv2', tab: 'Settings' },
          { k: 'enableBgp', label: 'Enable BGP', ...yes, def: false, tab: 'Settings', edit: true },
        ],
      },
      flowLog: {
        label: 'Flow log', plural: 'Flow logs', category: 'Monitoring', provider: 'Microsoft.Network/networkWatchers/flowLogs', icon: 'flowlog',
        fields: [
          { k: 'targetType', label: 'Flow log type', kind: 'select', options: ['Virtual network', 'Network security group'], def: 'Virtual network', tab: 'Basics', help: 'New NSG flow logs can no longer be created (since 30 June 2025); use virtual network flow logs.' },
          { k: 'target', label: 'Target virtual network', kind: 'ref', ref: 'vnet', tab: 'Basics' },
          { k: 'storageAccount', label: 'Storage account (same region as the target)', kind: 'ref', ref: 'storageAccount', tab: 'Basics' },
          { k: 'retentionDays', label: 'Retention (days, 0 = keep forever)', kind: 'number', min: 0, max: 365, def: 0, tab: 'Basics', edit: true },
          { k: 'trafficAnalytics', label: 'Enable traffic analytics', ...yes, def: false, tab: 'Analytics', edit: true },
          { k: 'workspace', label: 'Log Analytics workspace', kind: 'ref', ref: 'logAnalytics', optional: true, tab: 'Analytics', edit: true },
          { k: 'interval', label: 'Traffic analytics processing interval (minutes)', kind: 'select', options: ['10', '60'], def: '60', tab: 'Analytics', edit: true },
          { k: 'enabled', label: 'Enabled', ...yes, def: true, tab: 'Basics', edit: true },
        ],
      },
    });
  })();
  // ---- added for AZ-305 labs 4-6 (data platform, security & monitoring, event-driven apps) – additive ----
  // Rule registries used by small hooks in typeSpecificRules / childRules / createResource.
  const TYPE_RULES = {};   // type -> (env, props, existing) => error | null
  const CHILD_RULES = {};  // 'type.childKey' -> (env, res, child, existing) => error | null
  const REGION_RULES = {}; // type -> (env, res) => error | null (runs once at creation)
  const AFTER_CREATE = {}; // type -> (env, res) => void (side effects after creation, e.g. DNS integration)
  [['Azure Service Bus Data Owner', 'Allows full access to Azure Service Bus resources.'],
    ['Azure Service Bus Data Sender', 'Allows send access to Azure Service Bus resources.'],
    ['Azure Service Bus Data Receiver', 'Allows receive access to Azure Service Bus resources.'],
    ['EventGrid Data Sender', 'Allows send access to Event Grid events.'],
    ['Storage Queue Data Contributor', 'Read, write, and delete Azure Storage queues and queue messages.'],
    ['Key Vault Crypto User', 'Perform cryptographic operations using keys.'],
    ['Key Vault Reader', 'Read metadata of key vaults and its certificates, keys, and secrets. Cannot read secret contents.'],
    ['Security Admin', 'View and update permissions for Microsoft Defender for Cloud.'],
    ['Security Reader', 'View permissions for Microsoft Defender for Cloud.'],
    ['Cosmos DB Account Reader Role', 'Can read Azure Cosmos DB account data.'],
    ['API Management Service Contributor', 'Can manage service and the APIs.'],
  ].forEach(r => { if (!ROLE_NAMES.includes(r[0])) { ROLES.push(r); ROLE_NAMES.push(r[0]); } });
  POLICIES.push({ id: 'diag-keyvault-la', defId: '6b359d8f-f88d-4052-aa7c-32015963ecc1', name: 'Enable logging by category group for Key vaults (microsoft.keyvault/vaults) to Log Analytics', effect: 'DeployIfNotExists', roles: ['Log Analytics Contributor'],
    params: [{ k: 'logAnalytics', label: 'Log Analytics workspace (name or resource ID)', kind: 'text' }, { k: 'categoryGroup', label: 'Category group (audit or allLogs)', kind: 'text', def: 'audit' }, { k: 'diagnosticSettingName', label: 'Diagnostic setting name', kind: 'text', def: 'setByPolicy-LogAnalytics' }],
    desc: 'Deploys a diagnostic setting using a category group to route logs to a Log Analytics workspace for Key vaults. Needs a managed identity with Log Analytics Contributor; existing vaults are fixed with a remediation task.' });

  // Private endpoints: valid target sub-resources (group IDs) and their private DNS zones.
  const PE_GROUPS = { storageAccount: ['blob', 'dfs', 'file', 'queue', 'table', 'web'], sqlServer: ['sqlServer'], cosmosAccount: ['Sql', 'MongoDB', 'Cassandra', 'Gremlin', 'Table'], keyVault: ['vault'], serviceBusNamespace: ['namespace'], containerRegistry: ['registry'], webApp: ['sites'], functionApp: ['sites'], managedRedis: ['redisEnterprise'], apiManagement: ['Gateway'] };
  const PE_ZONES = { blob: 'privatelink.blob.core.windows.net', dfs: 'privatelink.dfs.core.windows.net', file: 'privatelink.file.core.windows.net', queue: 'privatelink.queue.core.windows.net', table: 'privatelink.table.core.windows.net', web: 'privatelink.web.core.windows.net', sqlServer: 'privatelink.database.windows.net', Sql: 'privatelink.documents.azure.com', MongoDB: 'privatelink.mongo.cosmos.azure.com', Cassandra: 'privatelink.cassandra.cosmos.azure.com', Gremlin: 'privatelink.gremlin.cosmos.azure.com', Table_cosmos: 'privatelink.table.cosmos.azure.com', vault: 'privatelink.vaultcore.azure.net', namespace: 'privatelink.servicebus.windows.net', registry: 'privatelink.azurecr.io', sites: 'privatelink.azurewebsites.net', redisEnterprise: 'privatelink.redis.azure.net', Gateway: 'privatelink.azure-api.net' };
  const peZone = (targetType, groupId) => (targetType === 'cosmosAccount' && groupId === 'Table' ? PE_ZONES.Table_cosmos : PE_ZONES[groupId]) || '';
  const ISO_DUR = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i;
  const isoSeconds = v => { const m = ISO_DUR.exec(String(v || '')); if (!m || String(v).toUpperCase() === 'P' || /T$/i.test(String(v))) return null; return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0); };
  const DIAG_CHILD = { label: 'Diagnostic settings', singular: 'diagnostic setting', key: 'name', fields: [
    { k: 'name', label: 'Diagnostic setting name', kind: 'text' },
    { k: 'workspace', label: 'Send to Log Analytics workspace', kind: 'ref', ref: 'logAnalytics' },
    { k: 'logs', label: 'Logs (category group)', kind: 'select', options: ['allLogs', 'audit', 'Selected categories', 'None'], def: 'allLogs' },
    { k: 'metrics', label: 'Metrics: AllMetrics', kind: 'bool', def: false },
    { k: 'destinationTable', label: 'Destination table', kind: 'select', options: ['Azure diagnostics', 'Resource specific'], def: 'Azure diagnostics' },
  ] };

  Object.assign(T, {
    privateEndpoint: {
      label: 'Private endpoint', plural: 'Private endpoints', category: 'Networking', provider: 'Microsoft.Network/privateEndpoints', icon: 'pe',
      fields: [
        { k: 'targetType', label: 'Resource type', kind: 'select', options: Object.keys(PE_GROUPS), labels: { storageAccount: 'Microsoft.Storage/storageAccounts', sqlServer: 'Microsoft.Sql/servers', cosmosAccount: 'Microsoft.DocumentDB/databaseAccounts', keyVault: 'Microsoft.KeyVault/vaults', serviceBusNamespace: 'Microsoft.ServiceBus/namespaces', containerRegistry: 'Microsoft.ContainerRegistry/registries', webApp: 'Microsoft.Web/sites (web app)', functionApp: 'Microsoft.Web/sites (function app)', managedRedis: 'Microsoft.Cache/redisEnterprise', apiManagement: 'Microsoft.ApiManagement/service' }, def: 'storageAccount', tab: 'Resource' },
        { k: 'target', label: 'Resource (name)', kind: 'text', tab: 'Resource' },
        { k: 'groupId', label: 'Target sub-resource', kind: 'select', options: [...new Set(Object.values(PE_GROUPS).flat())], def: 'blob', tab: 'Resource', help: 'Storage: blob, dfs, file, queue, table, web · SQL server: sqlServer · Cosmos DB: Sql … · Key Vault: vault · Service Bus: namespace · Web/Functions: sites · Azure Managed Redis: redisEnterprise' },
        { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', tab: 'Virtual Network' },
        { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', tab: 'Virtual Network' },
        { k: 'integrateDns', label: 'Integrate with private DNS zone (creates/links the privatelink zone)', kind: 'bool', def: true, tab: 'DNS' },
        { k: 'privateDnsZone', label: 'Private DNS zone (DNS zone group)', kind: 'ref', ref: 'privateDnsZone', optional: true, tab: 'DNS', edit: true },
      ],
    },
    sqlElasticPool: {
      label: 'SQL elastic pool', plural: 'SQL elastic pools', category: 'Databases', provider: 'Microsoft.Sql/servers/elasticPools', icon: 'sql',
      fields: [
        { k: 'server', label: 'Server', kind: 'ref', ref: 'sqlServer', tab: 'Basics' },
        { k: 'edition', label: 'Service tier', kind: 'select', options: ['GeneralPurpose', 'BusinessCritical', 'Hyperscale', 'Basic', 'Standard', 'Premium'], def: 'GeneralPurpose', tab: 'Basics', edit: true },
        { k: 'capacity', label: 'Pool size (vCores, or eDTUs for DTU tiers)', kind: 'number', min: 1, max: 4000, def: 2, tab: 'Basics', edit: true },
        { k: 'dbMinCapacity', label: 'Per database: minimum vCores/eDTUs', kind: 'number', min: 0, max: 128, def: 0, tab: 'Per database settings', edit: true },
        { k: 'dbMaxCapacity', label: 'Per database: maximum vCores/eDTUs', kind: 'number', min: 0.25, max: 4000, def: 2, tab: 'Per database settings', edit: true },
        { k: 'zoneRedundant', label: 'Zone redundancy', kind: 'bool', def: false, tab: 'Basics', edit: true },
        { k: 'haReplicas', label: 'High-availability replicas (Hyperscale)', kind: 'number', min: 0, max: 4, def: 0, tab: 'Basics', edit: true },
      ],
    },
    serviceBusNamespace: {
      label: 'Service Bus namespace', plural: 'Service Bus namespaces', category: 'Integration', provider: 'Microsoft.ServiceBus/namespaces', icon: 'bus',
      nameRule: { re: /^[A-Za-z][A-Za-z0-9-]{4,48}[A-Za-z0-9]$/, msg: 'Namespace names: 6–50 characters, start with a letter, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'sku', label: 'Pricing tier', kind: 'select', options: ['Basic', 'Standard', 'Premium'], def: 'Standard', tab: 'Basics', edit: true },
        { k: 'capacity', label: 'Messaging units (Premium)', kind: 'select', options: ['1', '2', '4', '8', '16'], def: '1', tab: 'Basics', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
        { k: 'minimumTls', label: 'Minimum TLS version', kind: 'select', options: ['1.2', '1.3'], def: '1.2', tab: 'Advanced', edit: true },
      ],
      children: {
        queues: { label: 'Queues', singular: 'queue', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text', re: /^[A-Za-z0-9][A-Za-z0-9._-]{0,259}$/, msg: 'Queue names: letters, numbers, periods, hyphens and underscores.' },
          { k: 'requiresSession', label: 'Enable sessions (FIFO per session; cannot be changed later)', kind: 'bool', def: false },
          { k: 'duplicateDetection', label: 'Enable duplicate detection (cannot be changed later)', kind: 'bool', def: false },
          { k: 'duplicateDetectionWindow', label: 'Duplicate detection window (ISO 8601, e.g. PT10M)', kind: 'text', def: 'PT10M' },
          { k: 'maxDeliveryCount', label: 'Max delivery count', kind: 'number', min: 1, max: 2000, def: 10 },
          { k: 'deadLetterOnExpiration', label: 'Enable dead lettering on message expiration', kind: 'bool', def: false },
          { k: 'lockDuration', label: 'Lock duration (ISO 8601, max PT5M)', kind: 'text', def: 'PT1M' },
          { k: 'maxMessageSizeKb', label: 'Max message size (KB, Premium up to 102400)', kind: 'number', min: 256, max: 102400, def: 256 },
        ] },
        topics: { label: 'Topics', singular: 'topic', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text', re: /^[A-Za-z0-9][A-Za-z0-9._-]{0,259}$/, msg: 'Topic names: letters, numbers, periods, hyphens and underscores.' },
          { k: 'duplicateDetection', label: 'Enable duplicate detection (cannot be changed later)', kind: 'bool', def: false },
          { k: 'maxMessageSizeKb', label: 'Max message size (KB, Premium up to 102400)', kind: 'number', min: 256, max: 102400, def: 256 },
        ] },
        subscriptions: { label: 'Topic subscriptions', singular: 'subscription', key: 'name', fields: [
          { k: 'name', label: 'Subscription name', kind: 'text' },
          { k: 'topic', label: 'Topic', kind: 'text' },
          { k: 'filterSql', label: 'SQL filter (empty = receive every message, 1=1)', kind: 'text', def: '' },
          { k: 'requiresSession', label: 'Enable sessions', kind: 'bool', def: false },
          { k: 'maxDeliveryCount', label: 'Max delivery count', kind: 'number', min: 1, max: 2000, def: 10 },
          { k: 'deadLetterOnExpiration', label: 'Enable dead lettering on message expiration', kind: 'bool', def: false },
          { k: 'forwardTo', label: 'Forward messages to queue/topic (optional)', kind: 'text', def: '' },
        ] },
        diagnosticSettings: DIAG_CHILD,
      },
    },
    eventGridSystemTopic: {
      label: 'Event Grid system topic', plural: 'Event Grid system topics', category: 'Integration', provider: 'Microsoft.EventGrid/systemTopics', icon: 'grid',
      fields: [
        { k: 'topicType', label: 'Topic type', kind: 'select', options: ['Microsoft.Storage.StorageAccounts', 'Microsoft.KeyVault.vaults', 'Microsoft.ServiceBus.Namespaces', 'Microsoft.Resources.ResourceGroups'], def: 'Microsoft.Storage.StorageAccounts', tab: 'Basics' },
        { k: 'source', label: 'Source resource (name)', kind: 'text', tab: 'Basics' },
        { k: 'systemAssignedIdentity', label: 'Enable system assigned identity', kind: 'bool', def: false, tab: 'Identity', edit: true },
      ],
      children: {
        eventSubscriptions: { label: 'Event subscriptions', singular: 'event subscription', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'endpointType', label: 'Endpoint type', kind: 'select', options: ['azurefunction', 'servicebusqueue', 'servicebustopic', 'storagequeue', 'eventhub', 'webhook'], def: 'azurefunction' },
          { k: 'endpoint', label: 'Endpoint (function app, namespace/queue, or URL)', kind: 'text' },
          { k: 'functionName', label: 'Function name (azurefunction endpoints)', kind: 'text', def: '' },
          { k: 'includedEventTypes', label: 'Filter to event types', kind: 'multi', options: ['Microsoft.Storage.BlobCreated', 'Microsoft.Storage.BlobDeleted', 'Microsoft.Storage.BlobRenamed', 'Microsoft.Storage.BlobTierChanged', 'Microsoft.KeyVault.SecretNearExpiry', 'Microsoft.KeyVault.SecretExpired'], def: [] },
          { k: 'subjectBeginsWith', label: 'Subject begins with', kind: 'text', def: '' },
          { k: 'subjectEndsWith', label: 'Subject ends with', kind: 'text', def: '' },
          { k: 'deadletterContainer', label: 'Dead-letter destination (storageaccount/container, optional)', kind: 'text', def: '' },
          { k: 'maxDeliveryAttempts', label: 'Max delivery attempts', kind: 'number', min: 1, max: 30, def: 30 },
        ] },
      },
    },
    functionApp: {
      label: 'Function App', plural: 'Function Apps', category: 'Web', provider: 'Microsoft.Web/sites', icon: 'func',
      nameRule: { re: /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/i, msg: 'App names: 2–60 characters, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'hostingPlan', label: 'Hosting option', kind: 'select', options: ['Flex Consumption', 'Functions Premium', 'App Service', 'Consumption'], def: 'Flex Consumption', tab: 'Basics', help: 'Flex Consumption is the recommended serverless plan. The Linux Consumption plan is legacy.' },
        { k: 'runtime', label: 'Runtime stack', kind: 'select', options: ['dotnet-isolated 10.0', 'dotnet-isolated 8.0', 'node 22', 'python 3.12', 'java 21', 'powershell 7.4'], def: 'dotnet-isolated 10.0', tab: 'Basics' },
        { k: 'instanceMemoryMb', label: 'Instance size (MB, Flex Consumption)', kind: 'select', options: ['512', '2048', '4096'], def: '2048', tab: 'Basics', edit: true },
        { k: 'maxInstances', label: 'Maximum instance count', kind: 'number', min: 1, max: 1000, def: 100, tab: 'Scale', edit: true },
        { k: 'alwaysReady', label: 'Always-ready instances', kind: 'number', min: 0, max: 1000, def: 0, tab: 'Scale', edit: true },
        { k: 'storageAccount', label: 'Storage account (host storage)', kind: 'ref', ref: 'storageAccount', tab: 'Storage' },
        { k: 'systemAssignedIdentity', label: 'System assigned managed identity', kind: 'bool', def: false, tab: 'Identity', edit: true },
        { k: 'vnetIntegrationSubnet', label: 'Outbound virtual network integration (vnet/subnet)', kind: 'text', def: '', tab: 'Networking', edit: true },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
        { k: 'httpsOnly', label: 'HTTPS Only', kind: 'bool', def: true, tab: 'Configuration', edit: true },
      ],
      children: {
        appSettings: { label: 'Environment variables', singular: 'app setting', key: 'name', fields: [
          { k: 'name', label: 'Name', kind: 'text' },
          { k: 'value', label: 'Value', kind: 'text' },
        ] },
        diagnosticSettings: DIAG_CHILD,
      },
    },
    apiManagement: {
      label: 'API Management service', plural: 'API Management services', category: 'Integration', provider: 'Microsoft.ApiManagement/service', icon: 'api',
      nameRule: { re: /^[A-Za-z][A-Za-z0-9-]{0,48}[A-Za-z0-9]$/, msg: 'Service names: 1–50 characters, start with a letter, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'sku', label: 'Pricing tier', kind: 'select', options: ['Consumption', 'Developer', 'Basic', 'Standard', 'Premium', 'Basic v2', 'Standard v2', 'Premium v2'], def: 'Developer', tab: 'Basics', edit: true },
        { k: 'capacity', label: 'Units', kind: 'number', min: 1, max: 31, def: 1, tab: 'Basics', edit: true },
        { k: 'publisherName', label: 'Organization name', kind: 'text', tab: 'Basics' },
        { k: 'publisherEmail', label: 'Administrator email', kind: 'text', tab: 'Basics' },
        { k: 'vnetType', label: 'Virtual network (connectivity type)', kind: 'select', options: ['None', 'External', 'Internal'], def: 'None', tab: 'Networking', edit: true },
        { k: 'vnet', label: 'Virtual network', kind: 'ref', ref: 'vnet', optional: true, tab: 'Networking', edit: true },
        { k: 'subnet', label: 'Subnet', kind: 'subnet', of: 'vnet', optional: true, tab: 'Networking', edit: true },
      ],
      children: {
        locations: { label: 'Locations (additional regions)', singular: 'location', key: 'name', fields: [
          { k: 'name', label: 'Region', kind: 'select', options: LOC_KEYS },
          { k: 'capacity', label: 'Units', kind: 'number', min: 1, max: 31, def: 1 },
        ] },
        diagnosticSettings: DIAG_CHILD,
      },
    },
    managedRedis: {
      label: 'Azure Managed Redis', plural: 'Azure Managed Redis', category: 'Databases', provider: 'Microsoft.Cache/redisEnterprise', icon: 'redis',
      nameRule: { re: /^[A-Za-z0-9][A-Za-z0-9-]{0,58}[A-Za-z0-9]$/, msg: 'Names: 1–60 characters, letters, numbers and hyphens.', globalUnique: true },
      fields: [
        { k: 'sku', label: 'Performance tier and size', kind: 'select', options: ['Balanced_B0', 'Balanced_B1', 'Balanced_B3', 'Balanced_B5', 'Balanced_B10', 'Balanced_B20', 'MemoryOptimized_M10', 'MemoryOptimized_M20', 'ComputeOptimized_X3', 'ComputeOptimized_X5', 'FlashOptimized_A250'], def: 'Balanced_B1', tab: 'Basics', edit: true },
        { k: 'highAvailability', label: 'High availability (replicate data)', kind: 'bool', def: true, tab: 'Basics' },
        { k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true },
        { k: 'clusteringPolicy', label: 'Clustering policy', kind: 'select', options: ['OSSCluster', 'EnterpriseCluster', 'NoCluster'], def: 'OSSCluster', tab: 'Advanced' },
        { k: 'modules', label: 'Modules (only at creation)', kind: 'multi', options: ['RediSearch', 'RedisJSON', 'RedisBloom', 'RedisTimeSeries'], def: [], tab: 'Advanced' },
        { k: 'minimumTls', label: 'Minimum TLS version', kind: 'select', options: ['1.2'], def: '1.2', tab: 'Advanced' },
      ],
    },
    defenderPlan: {
      label: 'Microsoft Defender for Cloud plan', plural: 'Microsoft Defender for Cloud plans', category: 'Security', provider: 'Microsoft.Security/pricings', icon: 'defender', global: true,
      nameRule: { re: /^(VirtualMachines|StorageAccounts|KeyVaults|CloudPosture|SqlServers|SqlServerVirtualMachines|OpenSourceRelationalDatabases|CosmosDbs|AppServices|Containers|Arm|Api|AI)$/, msg: 'Plan names: VirtualMachines, StorageAccounts, KeyVaults, CloudPosture, SqlServers, SqlServerVirtualMachines, OpenSourceRelationalDatabases, CosmosDbs, AppServices, Containers, Arm, Api, AI.' },
      fields: [
        { k: 'tier', label: 'Status (Free = off, Standard = on)', kind: 'select', options: ['Free', 'Standard'], def: 'Free', tab: 'Basics', edit: true },
        { k: 'subPlan', label: 'Plan (sub plan)', kind: 'select', options: ['', 'P1', 'P2', 'DefenderForStorageV2', 'PerKeyVault', 'PerTransaction'], def: '', tab: 'Basics', edit: true },
        { k: 'malwareScanning', label: 'On-upload malware scanning (Defender for Storage)', kind: 'bool', def: false, tab: 'Settings', edit: true },
        { k: 'sensitiveDataDiscovery', label: 'Sensitive data discovery', kind: 'bool', def: false, tab: 'Settings', edit: true },
      ],
    },
  });

  // Additional fields/children on existing types (pushed, so the original definitions stay untouched).
  T.sqlDatabase.fields.push(
    { k: 'elasticPoolName', label: 'SQL elastic pool', kind: 'ref', ref: 'sqlElasticPool', optional: true, tab: 'Basics', edit: true },
    { k: 'haReplicas', label: 'High-availability secondary replicas (Hyperscale)', kind: 'number', min: 0, max: 4, def: 0, tab: 'Basics', edit: true });
  T.sqlDatabase.fields.find(f => f.k === 'sku').options.push('GP_Gen5_4', 'GP_Gen5_8', 'BC_Gen5_4', 'HS_Gen5_4 (Hyperscale)', 'HS_Gen5_8 (Hyperscale)', 'ElasticPool');
  T.cosmosAccount.fields.push({ k: 'publicNetworkAccess', label: 'Public network access', kind: 'select', options: ['Enabled', 'Disabled'], def: 'Enabled', tab: 'Networking', edit: true });
  T.cosmosAccount.children.regions.fields.push({ k: 'zoneRedundant', label: 'Availability zones', kind: 'bool', def: false });
  T.cosmosAccount.children.sqlDatabases = { label: 'Databases', singular: 'database', key: 'name', fields: [{ k: 'name', label: 'Database id', kind: 'text' }] };
  T.cosmosAccount.children.containers = { label: 'Containers', singular: 'container', key: 'name', fields: [
    { k: 'name', label: 'Container id', kind: 'text' },
    { k: 'database', label: 'Database id', kind: 'text' },
    { k: 'partitionKey', label: 'Partition key (e.g. /customerId)', kind: 'text' },
    { k: 'throughputMode', label: 'Container throughput', kind: 'select', options: ['Autoscale', 'Manual'], def: 'Autoscale' },
    { k: 'maxThroughput', label: 'Autoscale max RU/s', kind: 'number', min: 1000, max: 1000000, def: 1000 },
    { k: 'throughput', label: 'Manual RU/s', kind: 'number', min: 400, max: 1000000, def: 400 },
    { k: 'defaultTtl', label: 'Time to live (seconds, -1 = on without default, 0 = off)', kind: 'number', min: -1, def: 0 },
  ] };
  T.logAnalytics.children.tables = { label: 'Tables', singular: 'table', key: 'name', fields: [
    { k: 'name', label: 'Table name', kind: 'text' },
    { k: 'plan', label: 'Table plan', kind: 'select', options: ['Analytics', 'Basic'], def: 'Analytics' },
    { k: 'retentionDays', label: 'Interactive retention (days, 4–730)', kind: 'number', min: 4, max: 730, def: 30 },
    { k: 'totalRetentionDays', label: 'Total retention (days, up to 4383 = 12 years)', kind: 'number', min: 4, max: 4383, def: 30 },
  ] };
  ['keyVault', 'storageAccount', 'sqlDatabase', 'sqlServer', 'cosmosAccount', 'webApp'].forEach(k => { T[k].children = T[k].children || {}; T[k].children.diagnosticSettings = DIAG_CHILD; });

  // ---- rules ----
  const subnetOf = (env, vnetName, snName) => { const v = findRes(env, 'vnet', vnetName); return v ? { vnet: v, sn: v.props.subnets.find(s => eqi(s.name, snName)) } : { vnet: null, sn: null }; };
  TYPE_RULES.privateEndpoint = (env, p) => {
    const groups = PE_GROUPS[p.targetType] || [];
    const tr = findRes(env, p.targetType, p.target);
    if (!tr) return `${(T[p.targetType] || {}).label || p.targetType} "${p.target}" was not found.`;
    p.target = tr.name;
    const g = groups.find(x => eqi(x, p.groupId));
    if (!g) return `Target sub-resource "${p.groupId}" is not valid for ${T[p.targetType].label.toLowerCase()} ${tr.name}. Valid values: ${groups.join(', ')}.`;
    p.groupId = g;
    if (p.targetType === 'storageAccount' && g === 'dfs' && !tr.props.hierarchicalNamespace) return 'The dfs sub-resource requires a storage account with hierarchical namespace (Data Lake Storage).';
    if (p.targetType === 'serviceBusNamespace' && tr.props.sku !== 'Premium') return 'Private endpoints for Service Bus require the Premium tier.';
    if (p.targetType === 'containerRegistry' && tr.props.sku !== 'Premium') return 'Private endpoints for Azure Container Registry require the Premium tier.';
    const { sn } = subnetOf(env, p.vnet, p.subnet);
    if (sn && sn.delegation && sn.delegation !== 'None') return `Subnet ${sn.name} is delegated to ${sn.delegation}; private endpoints can't be placed in a delegated subnet.`;
    if (sn && ['GatewaySubnet', 'AzureBastionSubnet', 'AzureFirewallSubnet'].includes(sn.name)) return `Private endpoints can't be placed in ${sn.name}.`;
    return null;
  };
  REGION_RULES.privateEndpoint = (env, res) => { const v = findRes(env, 'vnet', res.props.vnet); return v && v.location !== res.location ? `A private endpoint must be in the same region as its virtual network (${v.location}).` : null; };
  AFTER_CREATE.privateEndpoint = (env, pe) => {
    if (!pe.props.privateIp) pe.props.privateIp = nextIp(env, pe.props.vnet, pe.props.subnet);
    if (pe.props.integrateDns && !pe.props.privateDnsZone) {
      // Like the portal: create (or reuse) the privatelink zone, link it to the virtual network and register the A record.
      const zoneName = peZone(pe.props.targetType, pe.props.groupId);
      if (!zoneName) return;
      let zone = findRes(env, 'privateDnsZone', zoneName);
      if (!zone) { const r = createResource(env, 'privateDnsZone', { name: zoneName, resourceGroup: pe.resourceGroup }); if (!r.ok) return; zone = r.item; }
      if (!zone.props.vnetLinks.some(l => eqi(l.vnet, pe.props.vnet))) addChild(env, 'privateDnsZone', zone.name, zone.resourceGroup, 'vnetLinks', { name: `link-${pe.props.vnet}`, vnet: pe.props.vnet, autoRegistration: false });
      setPeDnsZone(env, pe, zone);
    }
  };
  function setPeDnsZone(env, pe, zone) {
    pe.props.privateDnsZone = zone.name; pe.props.integrateDns = true;
    if (!zone.props.records.some(r => eqi(r.name, pe.props.target))) zone.props.records.push({ name: pe.props.target, type: 'A', ttl: 10, value: pe.props.privateIp || '' });
  }
  TYPE_RULES.sqlElasticPool = (env, p, existing) => {
    if (p.dbMaxCapacity > p.capacity) return `The per-database maximum (${p.dbMaxCapacity}) cannot exceed the pool size (${p.capacity}).`;
    if (p.dbMinCapacity > p.dbMaxCapacity) return 'The per-database minimum cannot exceed the per-database maximum.';
    if (p.zoneRedundant && ['Basic', 'Standard'].includes(p.edition)) return 'Zone redundancy is not available for Basic or Standard elastic pools.';
    if (p.haReplicas > 0 && p.edition !== 'Hyperscale') return 'High-availability replicas can be set only for Hyperscale elastic pools.';
    if (['GeneralPurpose', 'BusinessCritical', 'Hyperscale'].includes(p.edition) && !Number.isInteger(Number(p.capacity))) return 'vCore pools need a whole number of vCores.';
    if (existing && !eqi(existing.props.server, p.server)) return 'An elastic pool cannot be moved to another server.';
    return null;
  };
  REGION_RULES.sqlElasticPool = (env, res) => { const s = findRes(env, 'sqlServer', res.props.server); if (s) res.location = s.location; return null; };
  TYPE_RULES.sqlDatabase = (env, p) => {
    if (p.elasticPoolName) {
      const pool = findRes(env, 'sqlElasticPool', p.elasticPoolName);
      if (pool && !eqi(pool.props.server, p.server)) return `Elastic pool ${pool.name} is on server ${pool.props.server}; a database can only join a pool on its own server.`;
      p.sku = 'ElasticPool'; p.elasticPool = true;
    } else {
      if (p.sku === 'ElasticPool') return 'Choose a compute size when the database is not in an elastic pool.';
      p.elasticPool = false;
    }
    const hs = /^HS_/.test(p.sku);
    if (p.haReplicas > 0 && !hs) return 'High-availability replicas can be configured only for Hyperscale databases (Business Critical includes its own replicas).';
    if (hs && p.zoneRedundant && !(p.haReplicas >= 1)) return 'A zone-redundant Hyperscale database needs at least one high-availability replica.';
    if (hs && p.zoneRedundant && !['Zone-redundant', 'Geo-zone-redundant'].includes(p.backupRedundancy)) return 'A zone-redundant Hyperscale database requires zone-redundant or geo-zone-redundant backup storage.';
    return null;
  };
  TYPE_RULES.cosmosAccount = (env, p) => (p.multiRegionWrites && p.consistency === 'Strong' ? 'Strong consistency is not supported for accounts with multi-region writes. Choose Bounded staleness, Session, Consistent prefix or Eventual.' : null);
  CHILD_RULES['cosmosAccount.containers'] = (env, res, c) => {
    if (res.props.api !== 'NoSQL') return 'Containers with SQL (NoSQL) databases are available for API for NoSQL accounts.';
    if (!res.props.sqlDatabases.some(d => eqi(d.name, c.database))) return `Database ${c.database} does not exist in ${res.name}. Create it first.`;
    if (!/^\/[A-Za-z0-9_$\-/]+$/.test(String(c.partitionKey || ''))) return 'The partition key path must start with / (for example /customerId).';
    if (res.props.capacityMode === 'Serverless') { c.throughputMode = 'Manual'; return null; }
    if (c.throughputMode === 'Autoscale' && (c.maxThroughput < 1000 || c.maxThroughput % 1000)) return 'Autoscale max throughput must be at least 1000 RU/s and a multiple of 1000.';
    if (c.throughputMode === 'Manual' && c.throughput % 100) return 'Manual throughput must be a multiple of 100 RU/s.';
    return null;
  };
  CHILD_RULES['storageAccount.lifecycleRules'] = (env, res, c) => (Number(c.archiveAfterDays) > 0 && /ZRS$/.test(res.props.sku) ? 'The Archive tier is not supported for ZRS, GZRS or RA-GZRS accounts. Use Cool or Cold instead.' : null);
  CHILD_RULES['cosmosAccount.sqlDatabases'] = (env, res) => (res.props.api !== 'NoSQL' ? 'SQL databases are available for API for NoSQL accounts.' : null);
  CHILD_RULES['logAnalytics.tables'] = (env, res, c) => {
    if (c.totalRetentionDays < c.retentionDays) return 'Total retention must be greater than or equal to the interactive retention.';
    if (c.plan === 'Basic' && c.retentionDays !== 30) c.retentionDays = 30; // Basic logs: 30 days interactive
    return null;
  };
  const diagRule = (env, res, c, existing) => {
    if (c.logs === 'None' && !c.metrics) return 'Select at least one log category group or metrics.';
    if (!existing && res.props.diagnosticSettings.length >= 5) return 'A resource can have at most 5 diagnostic settings.';
    if (c.logs === 'audit' && !['keyVault', 'sqlDatabase', 'sqlServer', 'storageAccount', 'cosmosAccount', 'serviceBusNamespace', 'apiManagement'].includes(res.type)) c.logs = 'allLogs';
    return null;
  };
  ['keyVault', 'storageAccount', 'sqlDatabase', 'sqlServer', 'cosmosAccount', 'webApp', 'serviceBusNamespace', 'functionApp', 'apiManagement'].forEach(k => { CHILD_RULES[`${k}.diagnosticSettings`] = diagRule; });
  TYPE_RULES.serviceBusNamespace = (env, p, existing) => {
    if (existing && existing.props.sku === 'Premium' && p.sku !== 'Premium') return 'A Premium namespace cannot be downgraded to Basic or Standard.';
    if (p.publicNetworkAccess === 'Disabled' && p.sku !== 'Premium') return 'Disabling public network access (private endpoints only) requires the Premium tier.';
    if (p.sku !== 'Premium') p.capacity = '1';
    if (existing && p.sku !== 'Premium' && existing.props.queues.some(q => q.maxMessageSizeKb > 256)) return 'Messages larger than 256 KB require the Premium tier.';
    return null;
  };
  const sbEntity = kind => (env, res, c, existing) => {
    const sku = res.props.sku;
    if (kind !== 'queue' && sku === 'Basic') return 'Topics and subscriptions require the Standard or Premium tier (Basic supports queues only).';
    if (c.requiresSession && sku === 'Basic') return 'Sessions require the Standard or Premium tier.';
    if (c.duplicateDetection && sku === 'Basic') return 'Duplicate detection requires the Standard or Premium tier.';
    if (existing && !!existing.requiresSession !== !!c.requiresSession) return 'Sessions can be enabled only when the entity is created. Create a new entity instead.';
    if (existing && kind !== 'subscription' && !!existing.duplicateDetection !== !!c.duplicateDetection) return 'Duplicate detection can be enabled only when the entity is created. Create a new entity instead.';
    if (c.maxMessageSizeKb > 256 && sku !== 'Premium') return 'Messages larger than 256 KB (up to 100 MB) require the Premium tier.';
    if (kind !== 'subscription' && c.duplicateDetection) { const s = isoSeconds(c.duplicateDetectionWindow); if (s === null || s < 20 || s > 7 * 86400) return 'The duplicate detection window must be an ISO 8601 duration between PT20S and P7D.'; }
    if (kind === 'queue') { const s = isoSeconds(c.lockDuration); if (s === null || s < 5 || s > 300) return 'Lock duration must be an ISO 8601 duration between PT5S and PT5M.'; }
    if (kind === 'subscription') {
      const tp = res.props.topics.find(t => eqi(t.name, c.topic));
      if (!tp) return `Topic ${c.topic} does not exist in ${res.name}.`;
      c.topic = tp.name;
      if (c.forwardTo && !res.props.queues.some(q => eqi(q.name, c.forwardTo)) && !res.props.topics.some(q => eqi(q.name, c.forwardTo))) return `Forwarding target ${c.forwardTo} does not exist in the namespace.`;
    }
    return null;
  };
  CHILD_RULES['serviceBusNamespace.queues'] = sbEntity('queue');
  CHILD_RULES['serviceBusNamespace.topics'] = sbEntity('topic');
  CHILD_RULES['serviceBusNamespace.subscriptions'] = sbEntity('subscription');
  const EG_SOURCE = { 'Microsoft.Storage.StorageAccounts': 'storageAccount', 'Microsoft.KeyVault.vaults': 'keyVault', 'Microsoft.ServiceBus.Namespaces': 'serviceBusNamespace' };
  TYPE_RULES.eventGridSystemTopic = (env, p, existing) => {
    if (existing) return null;
    const st = EG_SOURCE[p.topicType];
    if (st) {
      const src = findRes(env, st, p.source);
      if (!src) return `Source ${T[st].label.toLowerCase()} "${p.source}" was not found.`;
      p.source = src.name;
      const other = env.resources.find(r => r.type === 'eventGridSystemTopic' && eqi(r.props.source, src.name));
      if (other) return `Source ${src.name} already has a system topic (${other.name}). Only one system topic is allowed per source.`;
      if (st === 'storageAccount' && src.props.kind === 'FileStorage') return 'FileStorage accounts don\'t publish blob events.';
    }
    return null;
  };
  REGION_RULES.eventGridSystemTopic = (env, res) => { const st = EG_SOURCE[res.props.topicType]; const src = st && findRes(env, st, res.props.source); if (src && src.location !== res.location) return `A system topic must be in the same region as its source (${src.location}).`; return null; };
  CHILD_RULES['eventGridSystemTopic.eventSubscriptions'] = (env, res, c) => {
    if (/\*/.test(c.subjectBeginsWith + c.subjectEndsWith)) return 'Subject filters don\'t support wildcards.';
    if (c.endpointType === 'azurefunction') {
      const fa = findRes(env, 'functionApp', c.endpoint);
      if (!fa) return `Function app ${c.endpoint} was not found.`;
      c.endpoint = fa.name;
      if (!c.functionName) return 'Enter the name of the function that has the Event Grid trigger.';
    }
    if (c.endpointType === 'servicebusqueue' || c.endpointType === 'servicebustopic') {
      const [ns, ent] = String(c.endpoint).split('/');
      const n = findRes(env, 'serviceBusNamespace', ns);
      const coll = c.endpointType === 'servicebusqueue' ? 'queues' : 'topics';
      if (!n || !n.props[coll].some(q => eqi(q.name, ent))) return `Service Bus ${coll === 'queues' ? 'queue' : 'topic'} ${c.endpoint} was not found (use namespace/${coll === 'queues' ? 'queue' : 'topic'}).`;
    }
    if (c.endpointType === 'webhook' && !/^https:\/\//i.test(c.endpoint)) return 'Webhook endpoints must use HTTPS.';
    if (c.deadletterContainer) {
      const [acc, cont] = String(c.deadletterContainer).split('/');
      const sa = findRes(env, 'storageAccount', acc);
      if (!sa || !sa.props.containers.some(x => eqi(x.name, cont))) return `Dead-letter container ${c.deadletterContainer} was not found (use storageaccount/container).`;
    }
    return null;
  };
  // Outbound VNet integration for App Service and Functions: subnet must exist and be delegated correctly.
  function vnetIntegrationRule(env, p, delegation, autoDelegate) {
    if (!p.vnetIntegrationSubnet) return null;
    const [vn, sn] = String(p.vnetIntegrationSubnet).split('/');
    const { vnet, sn: subnet } = subnetOf(env, vn, sn);
    if (!vnet || !subnet) return `Subnet "${p.vnetIntegrationSubnet}" was not found. Use the format vnet/subnet.`;
    p.vnetIntegrationSubnet = `${vnet.name}/${subnet.name}`;
    if (subnet.delegation === 'None' && autoDelegate) subnet.delegation = delegation;
    if (subnet.delegation !== delegation) return `Subnet ${subnet.name} must be delegated to ${delegation} (it is ${subnet.delegation === 'None' ? 'not delegated' : `delegated to ${subnet.delegation}`}).`;
    return null;
  }
  TYPE_RULES.webApp = (env, p) => {
    const plan = findRes(env, 'appServicePlan', p.plan);
    if (p.vnetIntegrationSubnet && plan && plan.props.sku === 'F1') return 'Virtual network integration requires the Basic tier or higher.';
    return vnetIntegrationRule(env, p, 'Microsoft.Web/serverFarms', true);
  };
  TYPE_RULES.functionApp = (env, p) => {
    if (p.vnetIntegrationSubnet && p.hostingPlan === 'Consumption') return 'The Consumption plan does not support virtual network integration. Use Flex Consumption or Functions Premium.';
    return vnetIntegrationRule(env, p, p.hostingPlan === 'Flex Consumption' ? 'Microsoft.App/environments' : 'Microsoft.Web/serverFarms', p.hostingPlan !== 'Flex Consumption');
  };
  TYPE_RULES.apiManagement = (env, p) => {
    if (p.vnetType !== 'None' && !['Developer', 'Premium', 'Premium v2'].includes(p.sku)) return 'Virtual network injection (External/Internal) is available only in the Developer, Premium and Premium v2 tiers.';
    if (p.vnetType !== 'None' && (!p.vnet || !p.subnet)) return 'Select the virtual network and subnet for injection.';
    if (p.vnetType !== 'None') {
      const { sn } = subnetOf(env, p.vnet, p.subnet);
      if (sn && !sn.nsg) return `Subnet ${sn.name} needs a network security group for API Management injection.`;
      if (sn && sn.delegation && sn.delegation !== 'None' && p.sku !== 'Premium v2') return `Subnet ${sn.name} must not be delegated.`;
    }
    if (p.vnetType === 'None') { p.vnet = ''; p.subnet = ''; }
    if (p.sku === 'Developer' && p.capacity > 1) return 'The Developer tier supports a single unit.';
    if (p.sku === 'Consumption' && p.capacity > 1) p.capacity = 1;
    return null;
  };
  CHILD_RULES['apiManagement.locations'] = (env, res, c) => {
    if (res.props.sku !== 'Premium') return 'Multi-region deployment is available only in the Premium (classic) tier.';
    if (eqi(c.name, res.location)) return 'The primary region is already a location.';
    return null;
  };
  TYPE_RULES.managedRedis = (env, p, existing) => {
    const mods = p.modules || [];
    if (existing && JSON.stringify([...mods].sort()) !== JSON.stringify([...(existing.props.modules || [])].sort())) return 'Modules can only be added when the cache is created.';
    if (/^FlashOptimized/.test(p.sku) && mods.some(m => m !== 'RedisJSON')) return 'Flash Optimized supports only the RedisJSON module.';
    if (mods.includes('RediSearch') && p.clusteringPolicy !== 'EnterpriseCluster') return 'The RediSearch module requires the Enterprise clustering policy.';
    return null;
  };
  const DEF_SUB = { VirtualMachines: ['P1', 'P2'], StorageAccounts: ['DefenderForStorageV2'], KeyVaults: ['PerKeyVault', 'PerTransaction'] };
  TYPE_RULES.defenderPlan = (env, p, existing) => {
    const name = existing ? existing.name : null; // plans are subscription settings: created once, then updated
    if (p.tier === 'Free') { p.subPlan = ''; p.malwareScanning = false; p.sensitiveDataDiscovery = false; return null; }
    if (!name) return null;
    const subs = DEF_SUB[name];
    if (subs && !p.subPlan) p.subPlan = subs[subs.length === 2 && name === 'VirtualMachines' ? 1 : 0];
    if (p.subPlan && (!subs || !subs.includes(p.subPlan))) return `Sub plan ${p.subPlan} is not valid for ${name}${subs ? ` (valid: ${subs.join(', ')})` : ''}.`;
    if (p.malwareScanning && name !== 'StorageAccounts') return 'Malware scanning is a Defender for Storage setting.';
    if (p.sensitiveDataDiscovery && !['StorageAccounts', 'CloudPosture'].includes(name)) return 'Sensitive data discovery is available for Defender for Storage and Defender CSPM.';
    return null;
  };
  // Azure Policy deployIfNotExists: a new key vault in scope gets the diagnostic setting at creation time.
  AFTER_CREATE.keyVault = (env, kv) => {
    env.policyAssignments.filter(a => a.policy === 'diag-keyvault-la' && a.enforcement !== 'Disabled' && policyCanDeploy(env, a) && scopeChain(env, scopeOf(kv)).includes(a.scope)).forEach(a => deployKvDiag(env, a, kv));
  };
  Object.entries(T).forEach(([k, t]) => { t.key = k; });

  // ------------------------------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------------------------------
  const clone = o => JSON.parse(JSON.stringify(o));
  const lc = s => String(s == null ? '' : s).toLowerCase();
  const eqi = (a, b) => lc(a) === lc(b);
  const uid = () => Math.random().toString(16).slice(2, 10);

  function ipToInt(ip) {
    const p = String(ip).trim().split('.');
    if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
    return ((Number(p[0]) << 24) >>> 0) + (Number(p[1]) << 16) + (Number(p[2]) << 8) + Number(p[3]);
  }
  function parseCidr(c) {
    const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(String(c).trim());
    if (!m) return null;
    const ip = ipToInt(m[1]); const bits = Number(m[2]);
    if (ip === null || bits > 32) return null;
    const size = 2 ** (32 - bits);
    const start = Math.floor(ip / size) * size;
    return { start, end: start + size - 1, bits, aligned: start === ip, text: `${m[1]}/${bits}` };
  }
  const cidrWithin = (inner, outer) => inner.start >= outer.start && inner.end <= outer.end;
  const cidrOverlap = (a, b) => a.start <= b.end && b.start <= a.end;
  const list = v => (Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,;\s]+/)).map(s => String(s).trim()).filter(Boolean);

  // Short scope notation: sub | rg:<rg> | res:<type>:<rg>:<name> | mg:<name>
  function scopeOf(r) { return r.resourceGroup ? `res:${r.type}:${r.resourceGroup}:${r.name}` : `res:${r.type}::${r.name}`; }
  function scopeChain(env, scope) {
    const chain = [scope];
    const m = /^res:([^:]+):([^:]*):(.+)$/.exec(scope);
    if (m && m[2]) chain.push(`rg:${m[2]}`);
    const rg = /^rg:(.+)$/.exec(scope);
    if (scope !== 'sub' && !/^mg:/.test(scope)) chain.push('sub');
    (env.managementGroups || []).forEach(mg => chain.push(`mg:${mg.name}`));
    return [...new Set(chain)].filter(Boolean).concat(rg ? [] : []);
  }
  function describeScope(env, scope) {
    if (scope === 'sub') return `Subscription: ${env.subscription.name}`;
    let m = /^rg:(.+)$/.exec(scope); if (m) return `Resource group: ${m[1]}`;
    m = /^mg:(.+)$/.exec(scope); if (m) return `Management group: ${m[1]}`;
    m = /^res:([^:]+):([^:]*):(.+)$/.exec(scope); if (m) return `${(T[m[1]] || {}).label || m[1]}: ${m[3]}`;
    return scope;
  }
  // Converts an ARM id (/subscriptions/x/resourceGroups/rg/providers/.../name) or short notation.
  function normalizeScope(env, s) {
    if (!s) return 'sub';
    s = String(s).trim();
    if (/^(sub|rg:|res:|mg:)/.test(s)) return s;
    let m = /^\/providers\/Microsoft\.Management\/managementGroups\/([^/]+)/i.exec(s); if (m) return `mg:${m[1]}`;
    m = /^\/subscriptions\/[^/]+\/resourceGroups\/([^/]+)\/providers\/([^/]+\/[^/]+)\/([^/]+)/i.exec(s);
    if (m) {
      const type = Object.keys(T).find(k => eqi(T[k].provider, m[2])) || m[2];
      const r = env.resources.find(x => eqi(x.name, m[3]) && eqi(x.resourceGroup, m[1]));
      return `res:${r ? r.type : type}:${r ? r.resourceGroup : m[1]}:${r ? r.name : m[3]}`;
    }
    m = /^\/subscriptions\/[^/]+\/resourceGroups\/([^/]+)\/?$/i.exec(s);
    if (m) { const rg = env.resourceGroups.find(g => eqi(g.name, m[1])); return `rg:${rg ? rg.name : m[1]}`; }
    if (/^\/subscriptions\/[^/]+\/?$/i.test(s)) return 'sub';
    return s;
  }
  function armId(env, r) {
    if (r === 'sub') return `/subscriptions/${env.subscription.id}`;
    if (typeof r === 'string' && r.startsWith('rg:')) return `/subscriptions/${env.subscription.id}/resourceGroups/${r.slice(3)}`;
    return `/subscriptions/${env.subscription.id}/resourceGroups/${r.resourceGroup}/providers/${T[r.type].provider}/${r.name}`;
  }

  // ------------------------------------------------------------------------------------------
  // Environment
  // ------------------------------------------------------------------------------------------
  function initialEnv(lab) {
    const s = clone((lab && lab.initialState) || {});
    const env = {
      tenant: { domain: (lab && lab.tenant) || 'contoso.onmicrosoft.com', name: (lab && lab.tenantName) || 'Contoso' },
      subscription: { id: '8f3c2a10-4b7e-4d2a-9c61-5a0e7d9b1c42', name: (lab && lab.subscriptionName) || 'Azure Lab Subscription' },
      managementGroups: s.managementGroups || [],
      resourceGroups: (s.resourceGroups || []).map(g => ({ tags: {}, ...g })),
      resources: (s.resources || []).map(r => normalizeResource(r)),
      users: (s.users || []).map(u => ({ accountEnabled: true, department: '', jobTitle: '', usageLocation: '', userType: 'Member', ...u })),
      groups: (s.groups || []).map(g => ({ type: 'Security', membership: 'Assigned', members: [], owners: [], rule: '', description: '', ...g })),
      roleAssignments: (s.roleAssignments || []).map(a => ({ id: uid(), ...a })),
      locks: (s.locks || []).map(l => ({ id: uid(), notes: '', ...l })),
      policyAssignments: (s.policyAssignments || []).map(p => ({ id: uid(), params: {}, exclusions: [], ...p })),
      activity: [],
      seq: 0,
    };
    return env;
  }
  function normalizeResource(r) {
    const t = T[r.type];
    const out = { type: r.type, name: r.name, resourceGroup: r.resourceGroup || '', location: r.location || (t && t.global ? 'global' : 'eastus'), tags: r.tags || {}, props: {} };
    if (t) {
      t.fields.forEach(f => { out.props[f.k] = f.def !== undefined ? clone(f.def) : (f.kind === 'bool' ? false : ''); });
      Object.keys(t.children || {}).forEach(c => { out.props[c] = []; });
      Object.assign(out.props, clone(t.runtime || {}));
    }
    Object.assign(out.props, clone(r.props || {}));
    // Children supplied in a lab's initialState get the same defaults as children created in the portal/CLI.
    if (t) Object.entries(t.children || {}).forEach(([ck, cdef]) => {
      if (!Array.isArray(out.props[ck])) { out.props[ck] = []; return; }
      out.props[ck] = out.props[ck].map(item => {
        const full = {};
        cdef.fields.forEach(f => { full[f.k] = f.def !== undefined ? clone(f.def) : (f.kind === 'bool' ? false : ''); });
        return Object.assign(full, item);
      });
    });
    return out;
  }

  const findRg = (env, name) => env.resourceGroups.find(g => eqi(g.name, name));
  const findRes = (env, type, name, rg) => env.resources.find(r => r.type === type && eqi(r.name, name) && (!rg || eqi(r.resourceGroup, rg)));
  const findAny = (env, name) => env.resources.find(r => eqi(r.name, name));
  const findUser = (env, s) => env.users.find(u => eqi(u.upn, s) || eqi(u.displayName, s) || eqi(u.upn.split('@')[0], s));
  const findGroup = (env, s) => env.groups.find(g => eqi(g.name, s));

  function log(env, op, target, ok, detail) {
    env.seq = (env.seq || 0) + 1;
    env.activity.unshift({ n: env.seq, op, target, ok, detail: detail || '', at: new Date().toISOString() });
    if (env.activity.length > 300) env.activity.length = 300;
  }
  const fail = msg => ({ ok: false, error: msg });
  const done = (extra) => ({ ok: true, ...(extra || {}) });

  // ------------------------------------------------------------------------------------------
  // Locks & policy
  // ------------------------------------------------------------------------------------------
  function effectiveLocks(env, scope) {
    const chain = scopeChain(env, scope);
    return env.locks.filter(l => chain.includes(l.scope));
  }
  function lockBlocks(env, scope, action) {
    const ls = effectiveLocks(env, scope);
    if (ls.some(l => l.level === 'ReadOnly')) return `The scope is locked by a ReadOnly lock ("${ls.find(l => l.level === 'ReadOnly').name}"). Remove the lock first.`;
    if (action === 'delete' && ls.some(l => l.level === 'CanNotDelete')) return `The resource can't be deleted because of the delete lock "${ls.find(l => l.level === 'CanNotDelete').name}". Remove the lock first.`;
    return null;
  }
  function policiesFor(env, scope) {
    const chain = scopeChain(env, scope);
    return env.policyAssignments.filter(p => chain.includes(p.scope) && p.enforcement !== 'Disabled' && !(p.exclusions || []).some(x => chain.includes(x)));
  }
  // Applies modify policies and evaluates deny policies for a resource (or resource group when rgMode).
  function evaluatePolicy(env, res, rgMode) {
    const scope = rgMode ? `rg:${res.name}` : `rg:${res.resourceGroup}`;
    const ps = rgMode ? policiesFor(env, 'sub') : policiesFor(env, scope);
    const t = T[res.type] || {};
    for (const p of ps) {
      const prm = p.params || {};
      const def = p.policy;
      if (!rgMode && def === 'inherit-tag-rg' && prm.tagName && !(prm.tagName in res.tags)) {
        const rg = findRg(env, res.resourceGroup);
        if (rg && rg.tags && prm.tagName in rg.tags) res.tags[prm.tagName] = rg.tags[prm.tagName];
      }
      if (!rgMode && def === 'add-tag' && prm.tagName && !(prm.tagName in res.tags)) res.tags[prm.tagName] = prm.tagValue || '';
    }
    for (const p of ps) {
      const prm = p.params || {};
      const why = `Resource '${res.name}' was disallowed by policy assignment '${p.name}'`;
      switch (p.policy) {
        case 'allowed-locations':
          if (!rgMode && !t.global && res.location !== 'global' && !list(prm.listOfAllowedLocations).some(l => eqi(l, res.location))) return `${why} (Allowed locations: ${list(prm.listOfAllowedLocations).join(', ')}).`;
          break;
        case 'allowed-locations-rg':
          if (rgMode && !list(prm.listOfAllowedLocations).some(l => eqi(l, res.location))) return `${why} (Allowed locations for resource groups: ${list(prm.listOfAllowedLocations).join(', ')}).`;
          break;
        case 'allowed-vm-skus':
          if (!rgMode && (res.type === 'vm' || res.type === 'vmss') && !list(prm.listOfAllowedSKUs).some(s => eqi(s, res.props.size))) return `${why} (Allowed VM sizes: ${list(prm.listOfAllowedSKUs).join(', ')}).`;
          break;
        case 'require-tag':
          if (!rgMode && prm.tagName && !(prm.tagName in res.tags)) return `${why} (tag '${prm.tagName}' is required).`;
          break;
        case 'require-tag-value':
          if (!rgMode && prm.tagName && res.tags[prm.tagName] !== prm.tagValue) return `${why} (tag '${prm.tagName}' must have value '${prm.tagValue}').`;
          break;
        case 'require-tag-rg':
          if (rgMode && prm.tagName && !(prm.tagName in (res.tags || {}))) return `${why} (tag '${prm.tagName}' is required on resource groups).`;
          break;
        case 'not-allowed-types':
          if (!rgMode && list(prm.listOfResourceTypesNotAllowed).some(x => eqi(x, t.provider) || eqi(x, res.type))) return `${why} (resource type ${t.provider} is not allowed).`;
          break;
        default:
      }
    }
    return null;
  }

  // ------------------------------------------------------------------------------------------
  // Validation of resource properties
  // ------------------------------------------------------------------------------------------
  function coerce(f, v) {
    if (v === undefined) return undefined;
    switch (f.kind) {
      case 'bool': return v === true || v === 'true' || v === 'on' || v === 1 || v === '1' || v === 'yes' || v === 'Enabled';
      case 'number': return v === '' || v === null ? null : Number(v);
      case 'multi': case 'list': case 'cidrs': case 'ips': return list(v);
      default: return v === null ? '' : String(v).trim();
    }
  }
  function checkField(env, f, v, ctx) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) {
      if (f.optional || f.def !== undefined || f.kind === 'bool') return null;
      return `${f.label} is required.`;
    }
    switch (f.kind) {
      case 'number':
        if (Number.isNaN(v)) return `${f.label} must be a number.`;
        if (f.min !== undefined && v < f.min) return `${f.label} must be at least ${f.min}.`;
        if (f.max !== undefined && v > f.max) return `${f.label} must be at most ${f.max}.`;
        break;
      case 'select':
        if (!f.options.some(o => o === v)) {
          const m = f.options.find(o => eqi(o, v));
          if (m) return { fix: m };
          return `${f.label}: "${v}" is not a valid value. Allowed: ${f.options.filter(Boolean).join(', ')}.`;
        }
        break;
      case 'multi': {
        const bad = v.filter(x => !f.options.some(o => eqi(o, x)));
        if (bad.length) return `${f.label}: invalid value(s) ${bad.join(', ')}.`;
        return { fix: v.map(x => f.options.find(o => eqi(o, x))) };
      }
      case 'cidr': if (!parseCidr(v)) return `${f.label}: "${v}" is not a valid CIDR (e.g. 10.0.1.0/24).`; if (!parseCidr(v).aligned) return `${f.label}: ${v} is not a valid network address for /${parseCidr(v).bits} (did you mean ${intToIp(parseCidr(v).start)}/${parseCidr(v).bits}?).`; break;
      case 'cidrs': for (const c of v) { const p = parseCidr(c); if (!p) return `${f.label}: "${c}" is not a valid CIDR.`; if (!p.aligned) return `${f.label}: ${c} is not a valid network address.`; } break;
      case 'ips': for (const c of v) if (ipToInt(c) === null) return `${f.label}: "${c}" is not a valid IP address.`; break;
      case 'text': if (f.re && !f.re.test(v)) return f.msg || `${f.label} is not valid.`; if (f.max && String(v).length > f.max) return `${f.label} must be at most ${f.max} characters.`; break;
      case 'ref': {
        const r = env.resources.find(x => x.type === f.ref && eqi(x.name, v));
        if (!r) return `${f.label}: ${T[f.ref].label} "${v}" was not found.`;
        return { fix: r.name, ref: r };
      }
      case 'subnet': {
        const vnetName = ctx[f.of];
        const vnet = vnetName && env.resources.find(x => x.type === 'vnet' && eqi(x.name, vnetName));
        if (!vnet) return `${f.label}: select a virtual network first.`;
        const sn = vnet.props.subnets.find(s => eqi(s.name, v));
        if (!sn) return `${f.label}: subnet "${v}" does not exist in ${vnet.name}.`;
        return { fix: sn.name };
      }
      default:
    }
    return null;
  }
  function intToIp(n) { return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'); }

  function validateProps(env, type, props, existing) {
    const t = T[type];
    for (const f of t.fields) {
      if (existing && props[f.k] === undefined) continue;
      const v = props[f.k];
      const r = checkField(env, f, v, props);
      if (typeof r === 'string') return r;
      if (r && r.fix !== undefined) props[f.k] = r.fix;
    }
    return typeSpecificRules(env, type, props, existing) || extTypeRules(env, type, props, existing);
  }

  function typeSpecificRules(env, type, p, existing) {
    if (TYPE_RULES[type]) { const xe = TYPE_RULES[type](env, p, existing); if (xe) return xe; } // AZ-305 labs 4-6 hook
    switch (type) {
      case 'storageAccount':
        if (p.performance === 'Premium' && !/^Premium_/.test(p.sku)) return 'Premium performance supports only Premium_LRS or Premium_ZRS redundancy.';
        if (p.performance === 'Standard' && /^Premium_/.test(p.sku)) return 'Premium_LRS / Premium_ZRS require Premium performance.';
        if (p.performance === 'Standard' && p.kind !== 'StorageV2') return 'Standard performance requires account kind StorageV2 (general-purpose v2).';
        if (p.performance === 'Premium' && p.kind === 'StorageV2' && !existing) return 'For Premium performance choose BlockBlobStorage (block blobs) or FileStorage (file shares) – or StorageV2 only for page blobs.';
        break;
      case 'vnet': {
        const cs = p.addressSpace.map(parseCidr);
        for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (cidrOverlap(cs[i], cs[j])) return 'Address spaces within a virtual network cannot overlap.';
        if (existing) {
          for (const sn of existing.props.subnets) if (!cs.some(c => cidrWithin(parseCidr(sn.prefix), c))) return `Address space can't be removed: subnet ${sn.name} (${sn.prefix}) uses it.`;
          for (const pe of existing.props.peerings) {
            const remote = findRes(env, 'vnet', pe.remoteVnet);
            if (remote && remote.props.addressSpace.some(a => cs.some(c => cidrOverlap(parseCidr(a), c)))) return `The new address space overlaps with peered network ${remote.name}.`;
          }
        }
        break;
      }
      case 'vm': {
        if (p.availabilityOption === 'Availability zone' && !p.zone) return 'Select an availability zone (1, 2 or 3).';
        if (p.availabilityOption !== 'Availability zone' && p.zone) p.zone = '';
        if (p.availabilityOption === 'Availability set' && !p.availabilitySet) return 'Select an availability set.';
        if (p.availabilityOption !== 'Availability set') p.availabilitySet = '';
        if (p.publicIp) { const pip = findRes(env, 'publicIp', p.publicIp); if (pip && env.resources.some(r => r.type === 'vm' && r !== existing && eqi(r.props.publicIp, pip.name))) return `Public IP ${pip.name} is already associated with another network interface.`; }
        if (/Windows/.test(p.image) && p.authType === 'SSH public key') p.authType = 'Password';
        if (p.publicInboundPorts === 'None') p.inboundPorts = [];
        if (/ZRS/.test(p.osDiskType) && p.availabilityOption === 'Availability zone') { /* allowed */ }
        break;
      }
      case 'bastion': {
        const v = findRes(env, 'vnet', p.vnet);
        if (!v) break;
        const sn = v.props.subnets.find(s => s.name === 'AzureBastionSubnet');
        if (p.sku !== 'Developer' && !sn) return `Virtual network ${v.name} must contain a subnet named AzureBastionSubnet (prefix /26 or larger) for the ${p.sku} tier.`;
        if (sn && parseCidr(sn.prefix).bits > 26 && p.sku !== 'Developer') return 'AzureBastionSubnet must be /26 or larger.';
        if (p.sku !== 'Developer' && !p.publicIp && p.sku !== 'Premium') return 'A Standard SKU public IP address is required.';
        if (p.nativeClient && !['Standard', 'Premium'].includes(p.sku)) return 'Native client support requires the Standard or Premium tier.';
        break;
      }
      case 'appServicePlan':
        if (p.zoneRedundant && !/v3|mv3|I1v2/.test(p.sku)) return 'Zone redundancy requires a Premium v3 (or Isolated v2) plan.';
        if (p.zoneRedundant && p.instances < 2) return 'Zone-redundant plans need at least 2 instances.';
        if (p.sku === 'F1' && p.instances > 1) return 'Free plans support a single instance.';
        if (p.autoscale !== 'Manual' && /^(F1|B\d)$/.test(p.sku)) return 'Autoscale requires Standard tier or higher.';
        if (p.autoscale === 'Automatic' && !/v3|mv3/.test(p.sku)) return 'Automatic scaling requires a Premium v2/v3 plan.';
        break;
      case 'containerRegistry':
        if (p.zoneRedundancy && p.sku !== 'Premium') return 'Zone redundancy requires the Premium tier.';
        if (p.publicNetworkAccess === 'Disabled' && p.sku !== 'Premium') return 'Private endpoints / disabling public access require the Premium tier.';
        break;
      case 'containerApp':
        if (p.minReplicas > p.maxReplicas) return 'Min replicas cannot exceed max replicas.';
        break;
      case 'vmss':
        if (p.scalingPolicy === 'Autoscaling' && p.minInstances > p.maxInstances) return 'Minimum instances cannot exceed maximum instances.';
        break;
      case 'loadBalancer':
        if (p.type === 'Public' && p.frontendPublicIp === '') return 'A public load balancer needs a frontend public IP address.';
        if (p.type === 'Internal' && !p.frontendVnet) return 'An internal load balancer needs a virtual network and subnet.';
        break;
      case 'keyVault':
        if (existing && existing.props.purgeProtection && p.purgeProtection === false) return 'Purge protection cannot be disabled once it is enabled.';
        break;
      case 'recoveryVault': case 'backupVault':
        if (existing && existing.props.softDelete === 'Always-on (irreversible)' && p.softDelete && p.softDelete !== 'Always-on (irreversible)') return 'Always-on soft delete cannot be disabled.';
        if (existing && existing.props.immutability === 'Enabled and locked' && p.immutability && p.immutability !== 'Enabled and locked') return 'A locked immutable vault cannot be unlocked.';
        if (existing && type === 'recoveryVault' && p.storageRedundancy && p.storageRedundancy !== existing.props.storageRedundancy && existing.props.protectedItems.length) return 'Storage redundancy can only be changed before any item is protected.';
        if (p.crossRegionRestore && (p.storageRedundancy || (existing && existing.props.storageRedundancy)) !== 'GeoRedundant') return 'Cross Region Restore requires GeoRedundant storage.';
        break;
      case 'sqlDatabase':
        if (p.zoneRedundant && /^(Basic|S\d)$/.test(p.sku)) return 'Zone redundancy is not available for Basic/Standard (DTU) tiers.';
        break;
      case 'cosmosAccount':
        if (p.capacityMode === 'Serverless' && p.multiRegionWrites) return 'Serverless accounts support a single region only.';
        break;
      default:
    }
    return null;
  }

  // ------------------------------------------------------------------------------------------
  // Operations (shared by the portal UI and the CLI)
  // ------------------------------------------------------------------------------------------
  function createResourceGroup(env, d) {
    const name = String(d.name || '').trim();
    if (!/^[-\w._()]{1,90}$/.test(name) || /\.$/.test(name)) return fail('Resource group names: up to 90 characters – letters, digits, underscores, hyphens, periods (not at the end) and parentheses.');
    if (findRg(env, name)) return fail(`A resource group named ${name} already exists in this subscription.`);
    const loc = lc(d.location || 'eastus');
    if (!LOC_KEYS.includes(loc)) return fail(`"${d.location}" is not a valid region.`);
    const rg = { name, location: loc, tags: d.tags || {} };
    const denied = evaluatePolicy(env, rg, true);
    if (denied) { log(env, 'Create resource group', name, false, denied); return fail(denied); }
    env.resourceGroups.push(rg);
    log(env, 'Create resource group', name, true);
    return done({ item: rg });
  }
  function updateResourceGroup(env, name, patch) {
    const rg = findRg(env, name);
    if (!rg) return fail(`Resource group ${name} not found.`);
    const blocked = lockBlocks(env, `rg:${rg.name}`, 'update');
    if (blocked && patch.tags) return fail(blocked);
    if (patch.tags) {
      const test = { ...rg, tags: patch.tags };
      const denied = evaluatePolicy(env, test, true);
      if (denied) return fail(denied);
      rg.tags = patch.tags;
    }
    log(env, 'Update resource group', rg.name, true);
    return done({ item: rg });
  }
  function deleteResourceGroup(env, name) {
    const rg = findRg(env, name);
    if (!rg) return fail(`Resource group ${name} not found.`);
    const scopes = [`rg:${rg.name}`, ...env.resources.filter(r => eqi(r.resourceGroup, rg.name)).map(scopeOf)];
    for (const s of scopes) { const b = lockBlocks(env, s, 'delete'); if (b) { log(env, 'Delete resource group', rg.name, false, b); return fail(b); } }
    env.resources = env.resources.filter(r => !eqi(r.resourceGroup, rg.name));
    env.resourceGroups = env.resourceGroups.filter(g => g !== rg);
    env.locks = env.locks.filter(l => !scopes.includes(l.scope));
    env.roleAssignments = env.roleAssignments.filter(a => !scopes.includes(a.scope));
    log(env, 'Delete resource group', rg.name, true);
    return done();
  }

  function createResource(env, type, d) {
    const t = T[type];
    if (!t) return fail(`Unknown resource type ${type}.`);
    const name = String(d.name || '').trim();
    if (!name) return fail('Name is required.');
    if (t.nameRule && !t.nameRule.re.test(name)) return fail(t.nameRule.msg);
    if (!t.global || d.resourceGroup) {
      if (!d.resourceGroup) return fail('Resource group is required.');
      if (!findRg(env, d.resourceGroup)) return fail(`Resource group ${d.resourceGroup} does not exist.`);
    }
    const rgName = d.resourceGroup ? findRg(env, d.resourceGroup).name : '';
    if (t.nameRule && t.nameRule.globalUnique ? env.resources.some(r => r.type === type && eqi(r.name, name)) : findRes(env, type, name, rgName)) return fail(t.nameRule && t.nameRule.globalUnique ? `The name ${name} is already taken. ${t.label} names must be globally unique.` : `A ${t.label.toLowerCase()} named ${name} already exists in ${rgName}.`);
    const loc = t.global ? 'global' : lc(d.location || (findRg(env, rgName) || {}).location || 'eastus');
    if (!t.global && !LOC_KEYS.includes(loc)) return fail(`"${d.location}" is not a valid region.`);
    const blocked = rgName && lockBlocks(env, `rg:${rgName}`, 'create');
    if (blocked) return fail(blocked);
    const res = normalizeResource({ type, name, resourceGroup: rgName, location: loc, tags: { ...(d.tags || {}) } });
    for (const f of t.fields) { const v = coerce(f, (d.props || {})[f.k]); if (v !== undefined) res.props[f.k] = v; }
    const err = validateProps(env, type, res.props, null);
    if (err) { log(env, `Create ${t.label}`, name, false, err); return fail(err); }
    const regionErr = regionRules(env, res) || (REGION_RULES[type] ? REGION_RULES[type](env, res) : null);
    if (regionErr) { log(env, `Create ${t.label}`, name, false, regionErr); return fail(regionErr); }
    const denied = evaluatePolicy(env, res, false);
    if (denied) { log(env, `Create ${t.label}`, name, false, denied); return fail(denied); }
    // initial children (e.g. vnet created with a first subnet)
    for (const [ck, cdef] of Object.entries(t.children || {})) {
      for (const child of ((d.props || {})[ck] || [])) {
        const r = validateChild(env, res, ck, cdef, child, null);
        if (!r.ok) { log(env, `Create ${t.label}`, name, false, r.error); return r; }
        res.props[ck].push(r.item);
      }
    }
    if (type === 'vm') afterVmCreate(env, res);
    if (AFTER_CHANGE[type]) AFTER_CHANGE[type](env, res);
    env.resources.push(res);
    if (AFTER_CREATE[type]) AFTER_CREATE[type](env, res); // AZ-305 labs 4-6 hook
    log(env, `Create ${t.label}`, name, true);
    return done({ item: res });
  }

  function regionRules(env, res) {
    const ext = extRegionRules(env, res); if (ext) return ext;
    const p = res.props;
    const same = (refType, refName, label) => {
      const r = findRes(env, refType, refName);
      if (r && r.location !== 'global' && r.location !== res.location) return `${label} ${r.name} is in ${r.location}; it must be in the same region as the ${T[res.type].label.toLowerCase()} (${res.location}).`;
      return null;
    };
    if (res.type === 'vm' || res.type === 'vmss') return same('vnet', p.vnet, 'Virtual network') || (p.publicIp && same('publicIp', p.publicIp, 'Public IP address')) || (p.availabilitySet && same('availabilitySet', p.availabilitySet, 'Availability set'));
    if (res.type === 'bastion') return same('vnet', p.vnet, 'Virtual network');
    if (res.type === 'webApp') return same('appServicePlan', p.plan, 'App Service plan');
    if (res.type === 'natGateway' && p.publicIp) return same('publicIp', p.publicIp, 'Public IP address');
    if (res.type === 'sqlDatabase') { const s = findRes(env, 'sqlServer', p.server); if (s && s.location !== res.location) res.location = s.location; }
    if (res.type === 'containerApp') { const e = findRes(env, 'containerAppEnv', p.environment); if (e) res.location = e.location; }
    return null;
  }

  function afterVmCreate(env, vm) {
    // A Basic NIC NSG with the selected inbound ports is created automatically (like the portal does).
    if (vm.props.nicNsg === 'Basic') {
      const nsgName = `${vm.name}-nsg`;
      if (!findRes(env, 'nsg', nsgName, vm.resourceGroup)) {
        const nsg = normalizeResource({ type: 'nsg', name: nsgName, resourceGroup: vm.resourceGroup, location: vm.location });
        let prio = 300;
        (vm.props.inboundPorts || []).forEach(pt => {
          const port = /\((\d+)\)/.exec(pt)[1];
          nsg.props.rules.push({ name: pt.split(' ')[0], priority: prio, direction: 'Inbound', access: 'Allow', protocol: 'TCP', source: 'Any', sourcePorts: '*', destination: 'Any', destinationPorts: port });
          prio += 20;
        });
        env.resources.push(nsg);
      }
      vm.props.nicNsgRef = nsgName;
    }
    vm.props.nic = `${vm.name}-nic`;
    vm.props.privateIp = nextIp(env, vm.props.vnet, vm.props.subnet);
  }
  function nextIp(env, vnetName, subnetName) {
    const v = findRes(env, 'vnet', vnetName); if (!v) return '';
    const sn = v.props.subnets.find(s => eqi(s.name, subnetName)); if (!sn) return '';
    const c = parseCidr(sn.prefix);
    const used = new Set(env.resources.filter(r => r.props && r.props.privateIp).map(r => r.props.privateIp));
    for (let i = c.start + 4; i < c.end; i++) { const ip = intToIp(i); if (!used.has(ip)) return ip; }
    return '';
  }

  function updateResource(env, type, name, rg, patch) {
    const t = T[type];
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${t ? t.label : type} ${name} not found.`);
    const blocked = lockBlocks(env, scopeOf(res), 'update');
    if (blocked) { log(env, `Update ${t.label}`, name, false, blocked); return fail(blocked); }
    const next = clone(res.props);
    const changed = {};
    for (const f of t.fields) {
      if (!patch.props || patch.props[f.k] === undefined) continue;
      const v = coerce(f, patch.props[f.k]);
      next[f.k] = v; changed[f.k] = v;
    }
    if (type === 'vm' && changed.size && res.props.powerState === 'running' && !patch.allowRunningResize) { /* resize on a running VM restarts it – allowed */ }
    if (type === 'storageAccount' && changed.sku && /^Premium/.test(res.props.sku) !== /^Premium/.test(changed.sku)) return fail('You cannot change between Standard and Premium performance tiers after creation.');
    if (type === 'storageAccount' && changed.hierarchicalNamespace !== undefined) return fail('Hierarchical namespace is set at creation (use the upgrade wizard to enable it).');
    const err = validateProps(env, type, next, res);
    if (err) { log(env, `Update ${t.label}`, name, false, err); return fail(err); }
    const test = { ...res, props: next, tags: patch.tags ? { ...patch.tags } : { ...res.tags } };
    const denied = evaluatePolicy(env, test, false);
    if (denied) { log(env, `Update ${t.label}`, name, false, denied); return fail(denied); }
    res.props = next;
    res.tags = test.tags;
    if (AFTER_CHANGE[type]) AFTER_CHANGE[type](env, res);
    log(env, `Update ${t.label}`, name, true, Object.keys(changed).join(', '));
    return done({ item: res });
  }

  function deleteResource(env, type, name, rg) {
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${type} ${name} not found.`);
    const blocked = lockBlocks(env, scopeOf(res), 'delete');
    if (blocked) { log(env, `Delete ${T[type].label}`, name, false, blocked); return fail(blocked); }
    // dependencies
    const users = env.resources.filter(r => r !== res && T[r.type] && T[r.type].fields.some(f => f.kind === 'ref' && f.ref === type && eqi(r.props[f.k], res.name)));
    const subnetUsers = env.resources.filter(r => r.type === 'vnet' && r.props.subnets.some(s => eqi(s.nsg, res.name) || eqi(s.routeTable, res.name) || eqi(s.natGateway, res.name)) && ['nsg', 'routeTable', 'natGateway'].includes(type));
    if (users.length || subnetUsers.length) {
      const msg = `${res.name} is in use by ${[...users, ...subnetUsers].map(r => r.name).join(', ')}. Remove the association first.`;
      log(env, `Delete ${T[type].label}`, name, false, msg); return fail(msg);
    }
    env.resources = env.resources.filter(r => r !== res);
    env.locks = env.locks.filter(l => l.scope !== scopeOf(res));
    env.roleAssignments = env.roleAssignments.filter(a => a.scope !== scopeOf(res));
    log(env, `Delete ${T[type].label}`, name, true);
    return done();
  }

  function validateChild(env, res, ck, cdef, data, existing) {
    const item = existing ? clone(existing) : {};
    for (const f of cdef.fields) {
      let v = coerce(f, data[f.k]);
      if (v === undefined) v = existing ? existing[f.k] : (f.def !== undefined ? clone(f.def) : (f.kind === 'bool' ? false : ''));
      item[f.k] = v;
    }
    for (const f of cdef.fields) {
      const r = checkField(env, f, item[f.k], item);
      if (typeof r === 'string') return fail(r);
      if (r && r.fix !== undefined) item[f.k] = r.fix;
    }
    const key = cdef.key;
    if (!item[key]) return fail(`${cdef.fields[0].label} is required.`);
    if (res.props[ck].some(c => c !== existing && eqi(c[key], item[key]))) return fail(`A ${cdef.singular} named ${item[key]} already exists.`);
    const err = childRules(env, res, ck, item, existing);
    if (err) return fail(err);
    return done({ item });
  }

  function childRules(env, res, ck, c, existing) {
    if (CHILD_RULES[`${res.type}.${ck}`]) { const xe = CHILD_RULES[`${res.type}.${ck}`](env, res, c, existing); if (xe) return xe; } // AZ-305 labs 4-6 hook
    if (res.type === 'vnet' && ck === 'subnets') {
      const p = parseCidr(c.prefix);
      if (!res.props.addressSpace.some(a => cidrWithin(p, parseCidr(a)))) return `Subnet address range ${c.prefix} is not contained in the virtual network address space (${res.props.addressSpace.join(', ')}).`;
      const o = res.props.subnets.find(s => s !== existing && s.name !== c.name && cidrOverlap(parseCidr(s.prefix), p));
      if (o) return `Subnet ${c.prefix} overlaps with subnet ${o.name} (${o.prefix}).`;
      if (p.bits > 29) return 'The smallest supported subnet is /29.';
      if (c.name === 'GatewaySubnet' && c.nsg) return 'Network security groups are not supported on GatewaySubnet.';
      if (c.name === 'AzureBastionSubnet' && p.bits > 26) return 'AzureBastionSubnet must be /26 or larger.';
      if (c.name === 'AzureFirewallSubnet' && p.bits > 26) return 'AzureFirewallSubnet must be /26 or larger.';
      for (const [k, tp] of [['nsg', 'nsg'], ['routeTable', 'routeTable'], ['natGateway', 'natGateway']]) {
        if (!c[k]) continue;
        const r = findRes(env, tp, c[k]);
        if (r && r.location !== res.location) return `${T[tp].label} ${r.name} must be in the same region as the virtual network (${res.location}).`;
      }
      if (existing && existing.prefix !== c.prefix && env.resources.some(r => (r.type === 'vm' || r.type === 'vmss') && eqi(r.props.vnet, res.name) && eqi(r.props.subnet, existing.name))) return `Subnet ${existing.name} is in use; its address range can't be changed.`;
    }
    if (res.type === 'vnet' && ck === 'peerings') {
      const remote = findRes(env, 'vnet', c.remoteVnet);
      if (!remote) return `Virtual network ${c.remoteVnet} not found.`;
      if (remote === res) return 'A virtual network cannot be peered with itself.';
      const overlap = res.props.addressSpace.some(a => remote.props.addressSpace.some(b => cidrOverlap(parseCidr(a), parseCidr(b))));
      if (overlap) return `Cannot peer ${res.name} with ${remote.name}: their address spaces overlap.`;
      if (!existing && res.props.peerings.some(pe => eqi(pe.remoteVnet, remote.name))) return `${res.name} is already peered with ${remote.name}.`;
      if (c.useRemoteGateways) {
        const back = remote.props.peerings.find(pe => eqi(pe.remoteVnet, res.name));
        if (!back || !back.allowGatewayTransit) return 'Use remote gateways requires the remote peering to allow gateway transit.';
      }
    }
    if (res.type === 'nsg' && ck === 'rules') {
      if (res.props.rules.some(r => r !== existing && r.direction === c.direction && Number(r.priority) === Number(c.priority))) return `A ${c.direction.toLowerCase()} rule with priority ${c.priority} already exists. Priorities must be unique per direction.`;
      if (!/^(\*|\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*)$/.test(String(c.destinationPorts).replace(/\s/g, ''))) return 'Destination port ranges must be *, a port, a range (1000-2000) or a comma-separated list.';
      if (!/^(\*|\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*)$/.test(String(c.sourcePorts).replace(/\s/g, ''))) return 'Source port ranges must be *, a port, a range or a comma-separated list.';
      for (const k of ['source', 'destination']) {
        const v = String(c[k]);
        if (!(v === '*' || SERVICE_TAGS.some(s => eqi(s, v)) || list(v).every(x => parseCidr(x) || ipToInt(x) !== null))) return `${k === 'source' ? 'Source' : 'Destination'} "${v}" must be Any, an IP address/CIDR list or a service tag (${SERVICE_TAGS.slice(1).join(', ')}).`;
        if (v === '*') c[k] = 'Any';
      }
      c.destinationPorts = String(c.destinationPorts).replace(/\s/g, '');
      c.sourcePorts = String(c.sourcePorts).replace(/\s/g, '');
    }
    if (res.type === 'routeTable' && ck === 'routes') {
      if (c.nextHopType === 'VirtualAppliance' && ipToInt(c.nextHopIp) === null) return 'Next hop address is required (a valid IP) for VirtualAppliance.';
      if (c.nextHopType !== 'VirtualAppliance') c.nextHopIp = '';
    }
    if (res.type === 'storageAccount' && ck === 'containers' && c.publicAccess !== 'None' && !res.props.allowBlobPublicAccess) return 'Anonymous access is not permitted on this storage account. Enable "Allow blob anonymous access" in Configuration first.';
    if (res.type === 'storageAccount' && ck === 'fileShares') {
      if (res.props.kind === 'BlockBlobStorage') return 'BlockBlobStorage accounts do not support file shares.';
      if (res.props.performance === 'Premium' && c.tier !== 'Premium') c.tier = 'Premium';
      if (res.props.performance === 'Standard' && c.tier === 'Premium') return 'Premium file shares require a FileStorage (Premium) account.';
    }
    if (res.type === 'storageAccount' && ck === 'containers' && res.props.kind === 'FileStorage') return 'FileStorage accounts support only file shares.';
    if (res.type === 'storageAccount' && ck === 'lifecycleRules') {
      if (res.props.kind === 'FileStorage') return 'Lifecycle management applies to blob data.';
      const seq = [c.coolAfterDays, c.coldAfterDays, c.archiveAfterDays, c.deleteAfterDays].filter(x => x > 0);
      for (let i = 1; i < seq.length; i++) if (seq[i] <= seq[i - 1]) return 'Each later action must use a larger number of days (cool < cold < archive < delete).';
      if (!seq.length && !(c.deleteVersionsAfterDays > 0)) return 'Add at least one action.';
      if (c.archiveAfterDays > 0 && /ZRS/.test(res.props.sku)) return 'The archive tier is not supported for ZRS, GZRS or RA-GZRS accounts.';
    }
    if (res.type === 'storageAccount' && ck === 'networkRules') {
      if (c.type === 'VirtualNetwork') {
        if (!c.vnet || !c.subnet) return 'Select a virtual network and subnet.';
        const v = findRes(env, 'vnet', c.vnet);
        const sn = v && v.props.subnets.find(s => eqi(s.name, c.subnet));
        if (sn && !(sn.serviceEndpoints || []).includes('Microsoft.Storage')) {
          sn.serviceEndpoints = [...(sn.serviceEndpoints || []), 'Microsoft.Storage']; // the portal enables it for you
        }
      } else if (!c.ipRange || !(parseCidr(c.ipRange) || ipToInt(c.ipRange) !== null)) return 'Enter a public IP address or CIDR range.';
    }
    if (res.type === 'webApp' && ck === 'slots') {
      const plan = findRes(env, 'appServicePlan', res.props.plan);
      if (plan && /^(F1|B\d)$/.test(plan.props.sku)) return `Deployment slots require Standard tier or higher (plan ${plan.name} is ${plan.props.sku}).`;
      const max = plan && /^S/.test(plan.props.sku) ? 5 : 20;
      if (res.props.slots.length >= max && !existing) return `The plan's tier supports at most ${max} slots.`;
      if (c.name === 'production') return 'The name "production" is reserved.';
    }
    if (res.type === 'webApp' && ck === 'customDomains') {
      const plan = findRes(env, 'appServicePlan', res.props.plan);
      if (plan && plan.props.sku === 'F1') return 'Custom domains are not supported on the Free (F1) tier.';
      if (plan && c.tls !== 'None' && /^(F1)$/.test(plan.props.sku)) return 'TLS bindings require Basic tier or higher.';
    }
    if (res.type === 'recoveryVault' && ck === 'protectedItems') {
      const pol = res.props.policies.find(p => eqi(p.name, c.policy));
      if (!pol) return `Backup policy ${c.policy} does not exist in the vault.`;
      if (pol.workload !== c.workload) return `Policy ${pol.name} is for ${pol.workload}, not ${c.workload}.`;
      if (c.workload === 'Azure Virtual Machine') {
        const vm = findRes(env, 'vm', c.name);
        if (!vm) return `Virtual machine ${c.name} not found.`;
        if (vm.location !== res.location) return `The vault must be in the same region as the VM (${vm.location}).`;
        const other = env.resources.find(r => r.type === 'recoveryVault' && r !== res && r.props.protectedItems.some(i => eqi(i.name, vm.name)));
        if (other) return `${vm.name} is already protected by vault ${other.name}.`;
        if (vm.props.securityType === 'Trusted launch virtual machines' && pol.policySubType !== 'Enhanced') return 'Trusted launch VMs require an Enhanced backup policy.';
      }
    }
    if (res.type === 'recoveryVault' && ck === 'replicatedItems') {
      const vm = findRes(env, 'vm', c.name);
      if (!vm) return `Virtual machine ${c.name} not found.`;
      if (eqi(c.targetRegion, vm.location)) return 'The target region must be different from the source region.';
      if (eqi(res.location, vm.location)) return 'For Site Recovery the vault must be in the target region, not the source region.';
      if (!eqi(res.location, c.targetRegion)) return `The vault is in ${res.location}; it must be in the target region (${c.targetRegion}).`;
    }
    if (res.type === 'recoveryVault' && ck === 'policies') {
      if (c.frequency === 'Hourly' && c.policySubType !== 'Enhanced' && c.workload === 'Azure Virtual Machine') return 'Hourly backups require an Enhanced policy.';
    }
    if (res.type === 'backupVault' && ck === 'protectedItems') {
      const pol = res.props.policies.find(p => eqi(p.name, c.policy));
      if (!pol) return `Backup policy ${c.policy} does not exist in the vault.`;
      if (pol.datasource !== c.datasource) return `Policy ${pol.name} is for ${pol.datasource}.`;
    }
    if (res.type === 'actionGroup' && ck === 'receivers' && c.type === 'Email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.value)) return 'Enter a valid e-mail address.';
    if (res.type === 'privateDnsZone' && ck === 'vnetLinks') {
      if (c.autoRegistration && env.resources.some(z => z.type === 'privateDnsZone' && z !== res && z.props.vnetLinks.some(l => l.autoRegistration && eqi(l.vnet, c.vnet)))) return 'A virtual network can be linked with auto registration to only one private DNS zone.';
      if (res.props.vnetLinks.some(l => l !== existing && eqi(l.vnet, c.vnet))) return `${c.vnet} is already linked to this zone.`;
    }
    if (res.type === 'loadBalancer' && ck === 'rules') {
      if (c.backendPool && !res.props.backendPools.some(b => eqi(b.name, c.backendPool))) return `Backend pool ${c.backendPool} does not exist on ${res.name}.`;
      if (c.probe && !res.props.probes.some(b => eqi(b.name, c.probe))) return `Health probe ${c.probe} does not exist on ${res.name}.`;
    }
    if (res.type === 'sqlServer' && ck === 'failoverGroups') {
      const partner = findRes(env, 'sqlServer', c.partnerServer);
      if (!partner) return `Secondary server ${c.partnerServer} not found.`;
      if (partner === res) return 'The secondary server must be a different server.';
      if (partner.location === res.location) return 'The secondary server must be in a different region from the primary server.';
      const missing = (c.databases || []).filter(d => !env.resources.some(r => r.type === 'sqlDatabase' && eqi(r.name, d) && eqi(r.props.server, res.name)));
      if (missing.length) return `Database(s) ${missing.join(', ')} not found on server ${res.name}.`;
    }
    if (res.type === 'containerRegistry' && ck === 'replications' && res.props.sku !== 'Premium') return 'Geo-replication requires the Premium tier.';
    if (res.type === 'containerRegistry' && ck === 'replications' && eqi(c.name, res.location)) return 'The home region is already a replica.';
    if (res.type === 'vm' && ck === 'dataDisks') {
      if (res.props.dataDisks.some(d => d !== existing && Number(d.lun) === Number(c.lun))) return `LUN ${c.lun} is already in use.`;
      if (/UltraSSD|PremiumV2/.test(c.sku) && c.caching !== 'None') return 'Ultra Disks and Premium SSD v2 only support host caching None.';
      if (/ZRS/.test(c.sku) && res.props.availabilityOption === 'Availability zone') { /* ok */ }
    }
    if (res.type === 'cosmosAccount' && ck === 'regions' && res.props.capacityMode === 'Serverless' && res.props.regions.length >= 1 && !existing) return 'Serverless accounts can only run in a single region.';
    return extChildRules(env, res, ck, c, existing);
  }

  function addChild(env, type, name, rg, ck, data) {
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${T[type] ? T[type].label : type} ${name} not found.`);
    const cdef = (T[type].children || {})[ck];
    if (!cdef) return fail(`Unknown collection ${ck}.`);
    const blocked = lockBlocks(env, scopeOf(res), 'update');
    if (blocked) return fail(blocked);
    const r = validateChild(env, res, ck, cdef, data, null);
    if (!r.ok) { log(env, `Add ${cdef.singular}`, `${name}/${data[cdef.key] || ''}`, false, r.error); return r; }
    res.props[ck].push(r.item);
    log(env, `Add ${cdef.singular}`, `${name}/${r.item[cdef.key]}`, true);
    return done({ item: r.item });
  }
  function updateChild(env, type, name, rg, ck, key, data) {
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${type} ${name} not found.`);
    const cdef = T[type].children[ck];
    const existing = res.props[ck].find(c => eqi(c[cdef.key], key));
    if (!existing) return fail(`${cdef.singular} ${key} not found.`);
    const blocked = lockBlocks(env, scopeOf(res), 'update');
    if (blocked) return fail(blocked);
    const r = validateChild(env, res, ck, cdef, { ...data, [cdef.key]: existing[cdef.key] }, existing);
    if (!r.ok) { log(env, `Update ${cdef.singular}`, `${name}/${key}`, false, r.error); return r; }
    Object.assign(existing, r.item);
    log(env, `Update ${cdef.singular}`, `${name}/${key}`, true);
    return done({ item: existing });
  }
  function removeChild(env, type, name, rg, ck, key) {
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${type} ${name} not found.`);
    const cdef = T[type].children[ck];
    const blocked = lockBlocks(env, scopeOf(res), 'update');
    if (blocked) return fail(blocked);
    const item = res.props[ck].find(c => eqi(c[cdef.key], key));
    if (!item) return fail(`${cdef.singular} ${key} not found.`);
    if (type === 'vnet' && ck === 'subnets' && env.resources.some(r => eqi(r.props.vnet, res.name) && eqi(r.props.subnet, item.name))) return fail(`Subnet ${item.name} is in use by a resource and can't be deleted.`);
    res.props[ck] = res.props[ck].filter(c => c !== item);
    log(env, `Delete ${cdef.singular}`, `${name}/${key}`, true);
    return done();
  }

  // Power operations for VMs
  function vmPower(env, name, rg, action) {
    const vm = findRes(env, 'vm', name, rg);
    if (!vm) return fail(`Virtual machine ${name} not found.`);
    const map = { start: 'running', stop: 'stopped', deallocate: 'deallocated', restart: 'running' };
    if (!map[action]) return fail('Unknown action.');
    const blocked = lockBlocks(env, scopeOf(vm), 'update');
    if (blocked && action !== 'restart') return fail(blocked);
    vm.props.powerState = map[action];
    log(env, `${action[0].toUpperCase()}${action.slice(1)} virtual machine`, name, true);
    return done({ item: vm });
  }

  // ---- Entra ID -------------------------------------------------------------------------------
  function createUser(env, d) {
    const domain = env.tenant.domain;
    let upn = String(d.upn || '').trim();
    if (upn && !upn.includes('@')) upn = `${upn}@${domain}`;
    if (!/^[A-Za-z0-9._'-]+@[A-Za-z0-9.-]+$/.test(upn)) return fail('Enter a valid user principal name (alias@domain).');
    if (!eqi(upn.split('@')[1], domain) && d.userType !== 'Guest') return fail(`The domain part must be a verified domain of the tenant (${domain}).`);
    if (findUser(env, upn)) return fail(`A user with UPN ${upn} already exists.`);
    if (!String(d.displayName || '').trim()) return fail('Display name is required.');
    const u = { upn, displayName: String(d.displayName).trim(), jobTitle: d.jobTitle || '', department: d.department || '', usageLocation: d.usageLocation || '', city: d.city || '', accountEnabled: d.accountEnabled !== false && d.accountEnabled !== 'false', userType: d.userType === 'Guest' ? 'Guest' : 'Member', manager: d.manager || '', licenses: list(d.licenses) };
    env.users.push(u);
    log(env, 'Create user', upn, true);
    refreshDynamicGroups(env);
    return done({ item: u });
  }
  function inviteGuest(env, d) {
    const email = String(d.email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid e-mail address.');
    const upn = `${email.replace('@', '_')}#EXT#@${env.tenant.domain}`;
    if (findUser(env, upn)) return fail('This guest has already been invited.');
    const u = { upn, mail: email, displayName: d.displayName || email, userType: 'Guest', accountEnabled: true, department: '', jobTitle: '', usageLocation: '', licenses: [] };
    env.users.push(u);
    log(env, 'Invite external user', email, true);
    refreshDynamicGroups(env);
    return done({ item: u });
  }
  function updateUser(env, upn, patch) {
    const u = findUser(env, upn);
    if (!u) return fail(`User ${upn} not found.`);
    ['displayName', 'jobTitle', 'department', 'usageLocation', 'city', 'manager'].forEach(k => { if (patch[k] !== undefined) u[k] = String(patch[k]); });
    if (patch.accountEnabled !== undefined) u.accountEnabled = patch.accountEnabled === true || patch.accountEnabled === 'true';
    if (patch.licenses !== undefined) {
      const lic = list(patch.licenses);
      if (lic.length && !u.usageLocation) return fail('A usage location must be set before a license can be assigned.');
      u.licenses = lic;
    }
    log(env, 'Update user', u.upn, true);
    refreshDynamicGroups(env);
    return done({ item: u });
  }
  function deleteUser(env, upn) {
    const u = findUser(env, upn);
    if (!u) return fail(`User ${upn} not found.`);
    env.users = env.users.filter(x => x !== u);
    env.groups.forEach(g => { g.members = g.members.filter(m => !eqi(m, u.upn)); g.owners = (g.owners || []).filter(m => !eqi(m, u.upn)); });
    env.roleAssignments = env.roleAssignments.filter(a => !eqi(a.principal, u.upn));
    log(env, 'Delete user', u.upn, true);
    return done();
  }
  function createGroup(env, d) {
    const name = String(d.name || '').trim();
    if (!name) return fail('Group name is required.');
    if (findGroup(env, name)) return fail(`A group named ${name} already exists.`);
    const type = d.type === 'Microsoft 365' ? 'Microsoft 365' : 'Security';
    const membership = ['Assigned', 'Dynamic User', 'Dynamic Device'].includes(d.membership) ? d.membership : 'Assigned';
    if (membership !== 'Assigned') {
      if (!String(d.rule || '').trim()) return fail('A dynamic membership rule is required.');
      const pr = parseRule(d.rule);
      if (pr.error) return fail(`Invalid membership rule: ${pr.error}`);
    }
    const g = { name, type, membership, description: d.description || '', rule: membership === 'Assigned' ? '' : String(d.rule).trim(), members: [], owners: list(d.owners), assignableToRoles: !!d.assignableToRoles };
    if (membership === 'Assigned') {
      for (const m of list(d.members)) {
        const u = findUser(env, m) || findGroup(env, m);
        if (!u) return fail(`Member ${m} not found.`);
        if (u.name && type === 'Microsoft 365') return fail('Microsoft 365 groups cannot contain other groups.');
        g.members.push(u.upn || u.name);
      }
    }
    env.groups.push(g);
    refreshDynamicGroups(env);
    log(env, 'Create group', name, true);
    return done({ item: g });
  }
  function updateGroup(env, name, patch) {
    const g = findGroup(env, name);
    if (!g) return fail(`Group ${name} not found.`);
    if (patch.description !== undefined) g.description = String(patch.description);
    if (patch.rule !== undefined) {
      if (g.membership === 'Assigned') return fail('This group has assigned membership.');
      const pr = parseRule(patch.rule); if (pr.error) return fail(`Invalid membership rule: ${pr.error}`);
      g.rule = String(patch.rule).trim();
    }
    refreshDynamicGroups(env);
    log(env, 'Update group', g.name, true);
    return done({ item: g });
  }
  function addMember(env, groupName, member) {
    const g = findGroup(env, groupName);
    if (!g) return fail(`Group ${groupName} not found.`);
    if (g.membership !== 'Assigned') return fail('Members of a dynamic group are managed by the membership rule. You cannot add members manually.');
    const u = findUser(env, member) || findGroup(env, member);
    if (!u) return fail(`${member} not found.`);
    if (u === g) return fail('A group cannot be a member of itself.');
    if (u.name && g.type === 'Microsoft 365') return fail('Microsoft 365 groups cannot contain other groups.');
    const id = u.upn || u.name;
    if (g.members.some(m => eqi(m, id))) return fail(`${id} is already a member.`);
    g.members.push(id);
    log(env, 'Add member', `${g.name} ← ${id}`, true);
    return done();
  }
  function removeMember(env, groupName, member) {
    const g = findGroup(env, groupName);
    if (!g) return fail(`Group ${groupName} not found.`);
    if (g.membership !== 'Assigned') return fail('Members of a dynamic group are managed by the membership rule.');
    const before = g.members.length;
    g.members = g.members.filter(m => !eqi(m, member) && !eqi(m.split('@')[0], member));
    if (before === g.members.length) return fail(`${member} is not a member.`);
    log(env, 'Remove member', `${g.name} − ${member}`, true);
    return done();
  }
  function deleteGroup(env, name) {
    const g = findGroup(env, name);
    if (!g) return fail(`Group ${name} not found.`);
    env.groups = env.groups.filter(x => x !== g);
    env.groups.forEach(x => { x.members = x.members.filter(m => !eqi(m, g.name)); });
    env.roleAssignments = env.roleAssignments.filter(a => !eqi(a.principal, g.name));
    log(env, 'Delete group', g.name, true);
    return done();
  }

  // Dynamic membership rules: (user.department -eq "Sales") -and (user.usageLocation -in ["NO","SE"]) ...
  function parseRule(rule) {
    const src = String(rule || '').trim();
    const tokens = [];
    const re = /\s*(\(|\)|-and|-or|-not|user\.[A-Za-z]+|device\.[A-Za-z]+|-eq|-ne|-startsWith|-notStartsWith|-contains|-notContains|-match|-notMatch|-in|-notIn|"[^"]*"|\[[^\]]*\]|true|false|null)/iy;
    let m; let pos = 0;
    while (pos < src.length) {
      re.lastIndex = pos;
      m = re.exec(src);
      if (!m) return { error: `unexpected text near "${src.slice(pos, pos + 15)}"` };
      tokens.push(m[1]); pos = re.lastIndex;
      while (pos < src.length && /\s/.test(src[pos])) pos++;
    }
    let i = 0;
    function expr() { let l = term(); while (eqi(tokens[i], '-or')) { i++; const r = term(); const a = l; l = { or: [a, r] }; } return l; }
    function term() { let l = factor(); while (eqi(tokens[i], '-and')) { i++; const r = factor(); const a = l; l = { and: [a, r] }; } return l; }
    function factor() {
      if (eqi(tokens[i], '-not')) { i++; return { not: factor() }; }
      if (tokens[i] === '(') { i++; const e = expr(); if (tokens[i] !== ')') throw new Error('missing )'); i++; return e; }
      const prop = tokens[i++]; const op = tokens[i++]; const val = tokens[i++];
      if (!/^(user|device)\./i.test(prop || '')) throw new Error(`expected a property such as user.department, got ${prop}`);
      if (!/^-/.test(op || '')) throw new Error(`expected an operator after ${prop}`);
      if (val === undefined) throw new Error(`missing value after ${op}`);
      let v;
      if (/^"/.test(val)) v = val.slice(1, -1);
      else if (/^\[/.test(val)) v = val.slice(1, -1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
      else if (/^(true|false)$/i.test(val)) v = /^true$/i.test(val);
      else v = null;
      return { prop: prop.split('.')[1], op: op.toLowerCase(), v };
    }
    try {
      if (!tokens.length) return { error: 'empty rule' };
      const ast = expr();
      if (i < tokens.length) return { error: `unexpected "${tokens[i]}"` };
      return { ast };
    } catch (e) { return { error: e.message }; }
  }
  function evalRule(ast, u) {
    if (ast.and) return evalRule(ast.and[0], u) && evalRule(ast.and[1], u);
    if (ast.or) return evalRule(ast.or[0], u) || evalRule(ast.or[1], u);
    if (ast.not) return !evalRule(ast.not, u);
    const key = Object.keys(u).find(k => eqi(k, ast.prop));
    const val = key ? u[key] : undefined;
    const s = lc(val); const v = Array.isArray(ast.v) ? ast.v.map(lc) : lc(ast.v);
    switch (ast.op) {
      case '-eq': return typeof ast.v === 'boolean' ? val === ast.v : s === v;
      case '-ne': return typeof ast.v === 'boolean' ? val !== ast.v : s !== v;
      case '-startswith': return s.startsWith(v);
      case '-notstartswith': return !s.startsWith(v);
      case '-contains': return s.includes(v);
      case '-notcontains': return !s.includes(v);
      case '-match': try { return new RegExp(ast.v, 'i').test(String(val || '')); } catch (e) { return false; }
      case '-notmatch': try { return !new RegExp(ast.v, 'i').test(String(val || '')); } catch (e) { return true; }
      case '-in': return Array.isArray(v) && v.includes(s);
      case '-notin': return Array.isArray(v) && !v.includes(s);
      default: return false;
    }
  }
  function refreshDynamicGroups(env) {
    env.groups.filter(g => g.membership === 'Dynamic User').forEach(g => {
      const pr = parseRule(g.rule);
      g.members = pr.ast ? env.users.filter(u => evalRule(pr.ast, u)).map(u => u.upn) : [];
    });
  }

  // ---- RBAC, locks, policy -------------------------------------------------------------------------
  function resolvePrincipal(env, p) {
    const u = findUser(env, p); if (u) return { id: u.upn, kind: 'User' };
    const g = findGroup(env, p); if (g) return { id: g.name, kind: 'Group' };
    const mi = env.resources.find(r => r.type === 'userAssignedIdentity' && eqi(r.name, p)); if (mi) return { id: mi.name, kind: 'Managed identity' };
    const mid = env.resources.find(r => r.type === 'userAssignedIdentity' && (eqi(fakeGuid(`p-${r.name}`), p) || eqi(armId(env, r), p))); if (mid) return { id: mid.name, kind: 'Managed identity' }; // principalId / resource ID from az identity show
    const sys = env.resources.find(r => r.props && r.props.systemAssignedIdentity && eqi(r.name, p)); if (sys) return { id: sys.name, kind: 'Managed identity (system)' };
    return null;
  }
  function scopeExists(env, scope) {
    if (scope === 'sub') return true;
    let m = /^rg:(.+)$/.exec(scope); if (m) return !!findRg(env, m[1]);
    m = /^mg:(.+)$/.exec(scope); if (m) return (env.managementGroups || []).some(g => eqi(g.name, m[1]));
    m = /^res:([^:]+):([^:]*):(.+)$/.exec(scope); if (m) return !!findRes(env, m[1], m[3], m[2] || null);
    return false;
  }
  function canonicalScope(env, scope) {
    let m = /^rg:(.+)$/.exec(scope); if (m) { const g = findRg(env, m[1]); return g ? `rg:${g.name}` : scope; }
    m = /^res:([^:]+):([^:]*):(.+)$/.exec(scope); if (m) { const r = findRes(env, m[1], m[3], m[2] || null); return r ? scopeOf(r) : scope; }
    return scope;
  }
  function assignRole(env, d) {
    const role = ROLE_NAMES.find(r => eqi(r, d.role));
    if (!role) return fail(`Role "${d.role}" not found.`);
    const pr = resolvePrincipal(env, d.principal);
    if (!pr) return fail(`Principal ${d.principal} not found. Use a user principal name, group name or managed identity.`);
    const scope = canonicalScope(env, normalizeScope(env, d.scope));
    if (!scopeExists(env, scope)) return fail(`Scope ${scope} does not exist.`);
    if (env.roleAssignments.some(a => eqi(a.principal, pr.id) && a.role === role && a.scope === scope)) return fail('The role assignment already exists.');
    const a = { id: uid(), principal: pr.id, principalType: pr.kind, role, scope, condition: d.condition || '' };
    env.roleAssignments.push(a);
    log(env, 'Create role assignment', `${role} → ${pr.id} @ ${describeScope(env, scope)}`, true);
    return done({ item: a });
  }
  function removeRole(env, id) {
    const a = env.roleAssignments.find(x => x.id === id);
    if (!a) return fail('Role assignment not found.');
    env.roleAssignments = env.roleAssignments.filter(x => x !== a);
    log(env, 'Delete role assignment', `${a.role} → ${a.principal}`, true);
    return done();
  }
  function removeRoleBy(env, principal, role, scope) {
    const sc = canonicalScope(env, normalizeScope(env, scope));
    const a = env.roleAssignments.find(x => eqi(x.principal, principal) && eqi(x.role, role) && (!scope || x.scope === sc));
    if (!a) return fail('Role assignment not found.');
    return removeRole(env, a.id);
  }
  function createLock(env, d) {
    const scope = canonicalScope(env, normalizeScope(env, d.scope));
    if (!scopeExists(env, scope)) return fail(`Scope ${scope} does not exist.`);
    const level = /read/i.test(d.level) ? 'ReadOnly' : 'CanNotDelete';
    const name = String(d.name || '').trim();
    if (!name) return fail('Lock name is required.');
    if (env.locks.some(l => l.scope === scope && eqi(l.name, name))) return fail(`A lock named ${name} already exists at this scope.`);
    const l = { id: uid(), name, level, scope, notes: d.notes || '' };
    env.locks.push(l);
    log(env, 'Create lock', `${name} (${level}) @ ${describeScope(env, scope)}`, true);
    return done({ item: l });
  }
  function removeLock(env, id) {
    const l = env.locks.find(x => x.id === id || x.name === id);
    if (!l) return fail('Lock not found.');
    env.locks = env.locks.filter(x => x !== l);
    log(env, 'Delete lock', l.name, true);
    return done();
  }
  function assignPolicy(env, d) {
    // Accepts the simulator id, the display name, or the built-in definition name/ID (…/policyDefinitions/<guid>).
    const defKey = String(d.policy || '').split('/').pop();
    const def = POLICIES.find(p => p.id === d.policy || eqi(p.name, d.policy) || (p.defId && eqi(p.defId, defKey)));
    if (!def) return fail(`Policy definition "${d.policy}" not found.`);
    const scope = canonicalScope(env, normalizeScope(env, d.scope));
    if (!scopeExists(env, scope)) return fail(`Scope ${scope} does not exist.`);
    const name = String(d.name || def.name).trim();
    if (env.policyAssignments.some(p => p.scope === scope && eqi(p.name, name))) return fail(`An assignment named ${name} already exists at this scope.`);
    const params = {};
    for (const p of def.params) {
      const v = (d.params || {})[p.k];
      if ((v === undefined || v === '') && p.def !== undefined) { params[p.k] = p.def; continue; }
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) return fail(`Parameter "${p.label}" is required.`);
      params[p.k] = ['locations', 'vmSizes', 'types'].includes(p.kind) ? list(v) : String(v);
      if (p.kind === 'locations') { const bad = params[p.k].filter(x => !LOC_KEYS.includes(lc(x))); if (bad.length) return fail(`Unknown location(s): ${bad.join(', ')}`); params[p.k] = params[p.k].map(lc); }
    }
    const a = { id: uid(), name, policy: def.id, policyName: def.name, scope, params, enforcement: d.enforcement === 'Disabled' ? 'Disabled' : 'Default', exclusions: list(d.exclusions).map(x => canonicalScope(env, normalizeScope(env, x))), createRemediation: !!d.createRemediation };
    const ie = policyIdentity(env, def, a, d); if (ie) return fail(ie); // AZ-305 labs 4-6 (managed identity for deployIfNotExists)
    env.policyAssignments.push(a);
    if (d.createRemediation && def.effect === 'DeployIfNotExists') remediatePolicy(env, a.name, `${a.name}-remediation`);
    log(env, 'Create policy assignment', `${name} @ ${describeScope(env, scope)}`, true);
    return done({ item: a });
  }
  function removePolicy(env, id) {
    const a = env.policyAssignments.find(x => x.id === id || x.name === id);
    if (!a) return fail('Policy assignment not found.');
    env.policyAssignments = env.policyAssignments.filter(x => x !== a);
    log(env, 'Delete policy assignment', a.name, true);
    return done();
  }
  // Compliance view: which existing resources violate a deny/audit assignment
  function compliance(env) {
    return env.policyAssignments.map(a => {
      const ids = [];
      env.resources.forEach(r => {
        if (!scopeChain(env, scopeOf(r)).includes(a.scope)) return;
        const test = { ...clone(r) };
        const one = { ...env, policyAssignments: [{ ...a, enforcement: 'Default' }] };
        const before = JSON.stringify(test.tags);
        const why = evaluatePolicy(one, test, false);
        if (why || JSON.stringify(test.tags) !== before) ids.push(r.name);
        if (a.policy === 'storage-secure-transfer' && r.type === 'storageAccount' && !r.props.httpsOnly) ids.push(r.name);
      });
      policyCompliance(env, a, ids); // AZ-305 labs 4-6 (deployIfNotExists)
      if (a.policy === 'allowed-locations-rg' || a.policy === 'require-tag-rg') env.resourceGroups.forEach(g => { const one = { ...env, policyAssignments: [{ ...a, scope: 'sub', enforcement: 'Default' }] }; if (evaluatePolicy(one, clone(g), true)) ids.push(g.name); });
      return { assignment: a.name, nonCompliant: [...new Set(ids)] };
    });
  }

  // Effective access (simple): roles that apply to a principal at a scope through inheritance and group membership
  function effectiveRoles(env, principal, scope) {
    const chain = scopeChain(env, scope);
    const ids = [principal];
    env.groups.forEach(g => { if (g.members.some(m => eqi(m, principal))) ids.push(g.name); });
    return env.roleAssignments.filter(a => ids.some(i => eqi(i, a.principal)) && chain.includes(a.scope));
  }

  // ------------------------------------------------------------------------------------------
  // Grader
  // ------------------------------------------------------------------------------------------
  function getPath(o, p) {
    return String(p).split('.').reduce((v, k) => (v === undefined || v === null ? undefined : (Array.isArray(v) && !/^\d+$/.test(k) ? undefined : v[Object.keys(v).find(x => eqi(x, k)) || k])), o);
  }
  function matchValue(v, cond) {
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, c]) => {
        switch (op) {
          case '$eq': return matchValue(v, c);
          case '$ne': return !matchValue(v, c);
          case '$in': return c.some(x => matchValue(v, x));
          case '$nin': return !c.some(x => matchValue(v, x));
          case '$gte': return Number(v) >= c;
          case '$lte': return Number(v) <= c;
          case '$gt': return Number(v) > c;
          case '$lt': return Number(v) < c;
          case '$exists': return c ? v !== undefined && v !== null && v !== '' : v === undefined || v === null || v === '';
          case '$contains': return Array.isArray(v) ? v.some(x => matchValue(x, c)) : lc(v).includes(lc(c));
          case '$containsAll': return Array.isArray(v) && c.every(cc => v.some(x => matchValue(x, cc)));
          case '$regex': return new RegExp(c, 'i').test(String(v == null ? '' : v));
          case '$len': return Array.isArray(v) && matchValue(v.length, c);
          case '$some': return Array.isArray(v) && v.some(x => matchWhere(x, c));
          case '$none': return !Array.isArray(v) || !v.some(x => matchWhere(x, c));
          case '$all': return Array.isArray(v) && v.length > 0 && v.every(x => matchWhere(x, c));
          case '$cidr': { const a = parseCidr(v); const b = parseCidr(c); return !!(a && b && a.start === b.start && a.bits === b.bits); }
          case '$within': { const a = parseCidr(v); const b = parseCidr(c); return !!(a && b && cidrWithin(a, b)); }
          case '$sameSet': return Array.isArray(v) && v.length === c.length && c.every(x => v.some(y => matchValue(y, x)));
          default: return false;
        }
      });
    }
    if (Array.isArray(cond)) return Array.isArray(v) && cond.length === v.length && cond.every(x => v.some(y => matchValue(y, x)));
    if (typeof cond === 'number') return Number(v) === cond;
    if (typeof cond === 'boolean') return v === cond || (cond === false && (v === undefined || v === null || v === ''));
    if (cond === null) return v === undefined || v === null || v === '';
    if (typeof v === 'number') return v === Number(cond);
    return lc(v) === lc(cond);
  }
  function matchWhere(obj, where) {
    if (!where) return true;
    if (where.$or) return where.$or.some(w => matchWhere(obj, w));
    return Object.entries(where).every(([k, cond]) => (k === '$or' ? true : matchValue(getPath(obj, k), cond)));
  }
  const COLLECTIONS = ['resources', 'resourceGroups', 'users', 'groups', 'roleAssignments', 'locks', 'policyAssignments', 'managementGroups'];
  function collectionItems(env, c) {
    if (c.collection === 'resources' || c.resource) {
      const type = c.resource || (c.where && c.where.type);
      return env.resources.filter(r => !type || r.type === type);
    }
    if (c.collection === 'roleAssignments') return env.roleAssignments.map(a => ({ ...a, scopeName: describeScope(env, a.scope) }));
    if (c.collection === 'groupMembers') {
      const g = findGroup(env, c.group);
      return g ? g.members.map(m => ({ member: m })) : [];
    }
    if (c.collection === 'effectiveRole') return effectiveRoles(env, c.principal, normalizeScope(env, c.scope));
    if (c.collection === 'ipFlow') { const r = ipFlowVerify(env, c); return r.ok ? [r] : []; }
    return env[c.collection] || [];
  }
  function evaluateCheck(env, c) {
    let items = collectionItems(env, c);
    const where = { ...(c.where || {}) };
    if (c.resource) delete where.type;
    items = items.filter(x => matchWhere(x, where));
    const n = items.length;
    let ok;
    if (c.count !== undefined) ok = matchValue(n, c.count);
    else if (c.absent) ok = n === 0;
    else ok = n > 0;
    return ok;
  }
  function gradeTask(env, task) {
    const checks = (task.checks || []).map(c => ({ label: c.label || '', passed: evaluateCheck(env, c) }));
    return { id: task.id, title: task.title, passed: checks.length > 0 && checks.every(c => c.passed), checks };
  }
  function gradeLab(lab, env) { return lab.tasks.map(t => gradeTask(env, t)); }

  function validateLab(lab) {
    const errs = [];
    let env;
    try { env = initialEnv(lab); } catch (e) { return [`initialState invalid: ${e.message}`]; }
    env.resources.forEach(r => { if (!T[r.type]) errs.push(`initialState resource ${r.name}: unknown type ${r.type}`); });
    (lab.tasks || []).forEach(t => (t.checks || []).forEach((c, i) => {
      if (c.resource && !T[c.resource]) errs.push(`task ${t.id} check ${i + 1}: unknown resource type ${c.resource}`);
      if (!c.resource && !COLLECTIONS.includes(c.collection) && !['groupMembers', 'effectiveRole', 'ipFlow'].includes(c.collection)) errs.push(`task ${t.id} check ${i + 1}: unknown collection ${c.collection}`);
      if (!c.label) errs.push(`task ${t.id} check ${i + 1}: label missing`);
      if (c.resource && c.where) {
        Object.keys(c.where).forEach(k => {
          const m = /^props\.([A-Za-z]+)/.exec(k);
          if (m && !T[c.resource].fields.some(f => f.k === m[1]) && !(T[c.resource].children || {})[m[1]] && !['powerState', 'nic', 'privateIp', 'status'].includes(m[1])) errs.push(`task ${t.id} check ${i + 1}: ${c.resource} has no property ${m[1]}`);
        });
      }
      try { evaluateCheck(env, c); } catch (e) { errs.push(`task ${t.id} check ${i + 1}: ${e.message}`); }
    }));
    // a fresh environment should not already pass every task
    const already = (lab.tasks || []).filter(t => gradeTask(env, t).passed).map(t => t.id);
    if (already.length) errs.push(`tasks already complete in the initial state: ${already.join(', ')}`);
    return errs;
  }

  // ------------------------------------------------------------------------------------------
  // Azure CLI (subset) – returns { out, err } text
  // ------------------------------------------------------------------------------------------
  function tokenize(line) {
    const out = []; let cur = ''; let q = null; let any = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === q) q = null; else cur += ch; continue; }
      if (ch === '"' || ch === "'") { q = ch; any = true; continue; }
      if (/\s/.test(ch)) { if (cur || any) { out.push(cur); cur = ''; any = false; } continue; }
      if (ch === '\\' && i === line.length - 1) continue;
      cur += ch;
    }
    if (q) throw new Error('unterminated quote');
    if (cur || any) out.push(cur);
    return out;
  }
  function parseArgs(tokens) {
    const args = {}; const pos = []; const rep = {};
    Object.defineProperty(args, '_rep', { value: rep, enumerable: false }); // every occurrence of a repeated flag
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^--?[A-Za-z]/.test(t)) {
        const key = t.replace(/^-+/, '');
        const vals = [];
        while (i + 1 < tokens.length && !/^--?[A-Za-z]/.test(tokens[i + 1])) vals.push(tokens[++i]);
        args[key] = vals.length === 0 ? true : vals.length === 1 ? vals[0] : vals;
        (rep[key] = rep[key] || []).push(vals);
      } else pos.push(t);
    }
    return { args, pos };
  }
  const A = (args, ...names) => { for (const n of names) if (args[n] !== undefined) return args[n]; return undefined; };
  function parseTags(v) {
    const tags = {};
    (Array.isArray(v) ? v : v === undefined || v === true ? [] : [v]).forEach(p => { const i = String(p).indexOf('='); if (i > 0) tags[p.slice(0, i)] = p.slice(i + 1); else if (p) tags[p] = ''; });
    return tags;
  }
  const json = o => JSON.stringify(o, null, 2);
  function showRes(env, r) {
    return json({ id: armId(env, r), name: r.name, type: T[r.type].provider, location: r.location, resourceGroup: r.resourceGroup, tags: r.tags, properties: r.props });
  }
  const yesNo = v => (v === true || v === 'true' || v === 'True' ? true : v === 'false' || v === 'False' ? false : undefined);

  const SKU_MAP = { vm: { size: 'size' } };
  function cli(env, line) {
    line = String(line || '').trim();
    if (!line || line.startsWith('#')) return { out: '' };
    if (line === 'clear') return { clear: true };
    if (line === 'help' || line === 'az' || line === 'az --help' || line === 'az help') return { out: CLI_HELP };
    if (/^(ls|pwd|whoami|cd)\b/.test(line)) return { out: line.startsWith('whoami') ? 'labadmin' : line.startsWith('pwd') ? '/home/labadmin' : '' };
    if (/^echo\s/.test(line)) return { out: line.slice(5).replace(/^["']|["']$/g, '') };
    if (/\$\(/.test(line)) { const sub = substituteCommands(env, line); if (sub.err) return sub; line = sub.line; }
    if (/^(Get|New|Set|Remove|Add|Connect)-Az/i.test(line)) return { err: 'This lab\'s Cloud Shell is running Bash. Use Azure CLI (az …) commands, or complete the task in the portal.' };
    let tokens;
    try { tokens = tokenize(line); } catch (e) { return { err: `ERROR: ${e.message}` }; }
    if (tokens[0] !== 'az') return { err: `bash: ${tokens[0]}: command not found` };
    const words = []; let i = 1;
    while (i < tokens.length && !tokens[i].startsWith('-')) words.push(tokens[i++]);
    const { args } = parseArgs(tokens.slice(i));
    if (args.help || args.h) return { out: CLI_HELP };
    const cmd = words.join(' ');
    const rg = A(args, 'resource-group', 'g');
    const name = A(args, 'name', 'n');
    const loc = A(args, 'location', 'l');
    const tags = args.tags !== undefined ? parseTags(args.tags) : undefined;
    const res = r => (r.ok ? { out: r.item ? (r.item.type && T[r.item.type] && r.item.props ? showRes(env, r.item) : json(r.item)) : '' } : { err: `(${r.code || 'BadRequest'}) ${r.error}` });
    const needRes = (type) => { const r = findRes(env, type, name, rg); return r || null; };
    const handler = CLI[cmd];
    if (!handler) {
      const close = Object.keys(CLI).filter(k => k.startsWith(words.slice(0, 2).join(' '))).slice(0, 8);
      return { err: `az: '${cmd}' is not supported in this simulated Cloud Shell.${close.length ? `\nSupported commands in this group:\n  az ${close.join('\n  az ')}` : '\nType "help" to list supported commands.'}` };
    }
    try { return applyQuery(handler({ env, args, rg, name, loc, tags, res, needRes }), args); } catch (e) { return { err: `ERROR: ${e.message}` }; }
  }

  const props = (args, map) => { const p = {}; Object.entries(map).forEach(([flag, k]) => { const v = A(args, ...flag.split('|')); if (v !== undefined) p[k] = v; }); return p; };
  // --default-action Deny = "Enabled from selected virtual networks and IP addresses" (unless --public-network-access is given).
  const storageProps = args => { const p = props(args, STORAGE_FLAGS); const da = A(args, 'default-action'); if (da !== undefined && p.publicNetworkAccess === undefined) p.publicNetworkAccess = lc(da) === 'deny' ? 'EnabledFromSelectedNetworks' : 'Enabled'; return p; };
  const STORAGE_FLAGS = { sku: 'sku', kind: 'kind', 'access-tier': 'accessTier', 'https-only': 'httpsOnly', 'allow-blob-public-access': 'allowBlobPublicAccess', 'allow-shared-key-access': 'allowSharedKeyAccess', 'min-tls-version': 'minimumTlsVersion', 'public-network-access': 'publicNetworkAccess', 'enable-hierarchical-namespace|hns': 'hierarchicalNamespace' };
  const CLI = {
    'account show': ({ env }) => ({ out: json({ id: env.subscription.id, name: env.subscription.name, tenantDefaultDomain: env.tenant.domain, state: 'Enabled', isDefault: true }) }),
    'account list': ({ env }) => ({ out: json([{ id: env.subscription.id, name: env.subscription.name, isDefault: true }]) }),
    'group create': ({ env, name, loc, tags, res }) => res(createResourceGroup(env, { name, location: loc, tags })),
    'group delete': ({ env, name, res }) => res(deleteResourceGroup(env, name)),
    'group list': ({ env }) => ({ out: table(env.resourceGroups.map(g => ({ Name: g.name, Location: g.location, Tags: Object.entries(g.tags || {}).map(([k, v]) => `${k}=${v}`).join(' ') }))) }),
    'group show': ({ env, name }) => { const g = findRg(env, name); return g ? { out: json({ id: armId(env, `rg:${g.name}`), ...g }) } : { err: `Resource group '${name}' could not be found.` }; },
    'group update': ({ env, name, args, res }) => { const g = findRg(env, name); if (!g) return { err: `Resource group '${name}' could not be found.` }; const t = { ...g.tags }; const set = args.set ? (Array.isArray(args.set) ? args.set : [args.set]) : []; set.forEach(s => { const m = /^tags\.([^=]+)=(.*)$/.exec(s); if (m) t[m[1]] = m[2]; }); if (args.tags) Object.assign(t, parseTags(args.tags)); return res(updateResourceGroup(env, name, { tags: t })); },
    'resource list': ({ env, rg }) => ({ out: table(env.resources.filter(r => !rg || eqi(r.resourceGroup, rg)).map(r => ({ Name: r.name, ResourceGroup: r.resourceGroup, Location: r.location, Type: T[r.type].provider }))) }),
    'resource tag': ({ env, args, res }) => { const ids = A(args, 'ids'); const nm = A(args, 'name', 'n'); const r = ids ? env.resources.find(x => eqi(armId(env, x), ids)) : findAny(env, nm); if (!r) return { err: 'Resource not found.' }; const t = parseTags(args.tags); return res(updateResource(env, r.type, r.name, r.resourceGroup, { tags: args['is-incremental'] || args.i ? { ...r.tags, ...t } : t })); },
    'tag update': ({ env, args, res }) => { const id = A(args, 'resource-id'); const op = lc(A(args, 'operation')); const r = env.resources.find(x => eqi(armId(env, x), id)); const t = parseTags(args.tags); if (!r) { const m = /resourceGroups\/([^/]+)$/i.exec(id || ''); if (m) { const g = findRg(env, m[1]); if (!g) return { err: 'Not found' }; const nt = op === 'replace' ? t : op === 'delete' ? Object.fromEntries(Object.entries(g.tags).filter(([k]) => !(k in t))) : { ...g.tags, ...t }; return res(updateResourceGroup(env, g.name, { tags: nt })); } return { err: 'Resource not found.' }; } const nt = op === 'replace' ? t : op === 'delete' ? Object.fromEntries(Object.entries(r.tags).filter(([k]) => !(k in t))) : { ...r.tags, ...t }; return res(updateResource(env, r.type, r.name, r.resourceGroup, { tags: nt })); },
    'storage account create': ({ env, args, name, rg, loc, tags, res }) => { const p = storageProps(args); if (p.sku && /^Premium/.test(p.sku)) p.performance = 'Premium'; return res(createResource(env, 'storageAccount', { name, resourceGroup: rg, location: loc, tags, props: p })); },
    'storage account update': ({ env, args, name, rg, tags, res }) => res(updateResource(env, 'storageAccount', name, rg, { props: storageProps(args), ...(tags ? { tags } : {}) })),
    'storage account delete': ({ env, name, rg, res }) => res(deleteResource(env, 'storageAccount', name, rg)),
    'storage account show': ({ env, needRes }) => { const r = needRes('storageAccount'); return r ? { out: showRes(env, r) } : { err: 'The storage account was not found.' }; },
    'storage account list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'storageAccount' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, ResourceGroup: r.resourceGroup, Location: r.location, Sku: r.props.sku, Kind: r.props.kind, AccessTier: r.props.accessTier }))) }),
    'storage account blob-service-properties update': ({ env, args, rg, res }) => { const acc = A(args, 'account-name', 'n'); const p = {}; if (args['enable-versioning'] !== undefined) p.blobVersioning = yesNo(args['enable-versioning']); if (args['enable-delete-retention'] !== undefined) p.blobSoftDeleteDays = yesNo(args['enable-delete-retention']) ? Number(A(args, 'delete-retention-days') || 7) : 0; if (args['enable-container-delete-retention'] !== undefined) p.containerSoftDeleteDays = yesNo(args['enable-container-delete-retention']) ? Number(A(args, 'container-delete-retention-days') || 7) : 0; return res(updateResource(env, 'storageAccount', acc, rg, { props: p })); },
    'storage account network-rule add': ({ env, args, rg, res }) => { const acc = A(args, 'account-name', 'name', 'n'); const ip = A(args, 'ip-address'); const vnet = A(args, 'vnet-name'); const sub = A(args, 'subnet'); return res(addChild(env, 'storageAccount', acc, rg, 'networkRules', ip ? { name: `ip-${ip}`, type: 'IPAddress', ipRange: ip } : { name: `${vnet}-${sub}`, type: 'VirtualNetwork', vnet, subnet: sub })); },
    'storage container create': ({ env, args, name, res }) => { const acc = A(args, 'account-name'); const r = findRes(env, 'storageAccount', acc); if (!r) return { err: `Storage account ${acc} not found.` }; const pa = A(args, 'public-access'); return res(addChild(env, 'storageAccount', acc, r.resourceGroup, 'containers', { name, publicAccess: pa ? ({ off: 'None', blob: 'Blob', container: 'Container' })[lc(pa)] || pa : 'None' })); },
    'storage container-rm create': ({ env, args, name, res }) => { const acc = A(args, 'storage-account'); const r = findRes(env, 'storageAccount', acc); if (!r) return { err: `Storage account ${acc} not found.` }; const pa = A(args, 'public-access'); return res(addChild(env, 'storageAccount', acc, r.resourceGroup, 'containers', { name, publicAccess: pa ? ({ none: 'None', blob: 'Blob', container: 'Container' })[lc(pa)] || pa : 'None', ...(A(args, 'default-encryption-scope', 'd') ? { defaultEncryptionScope: A(args, 'default-encryption-scope', 'd'), denyEncryptionScopeOverride: yesNo(A(args, 'deny-encryption-scope-override', 'fixed-scope')) === true } : {}) })); },
    'storage share-rm create': ({ env, args, name, res }) => { const acc = A(args, 'storage-account'); const r = findRes(env, 'storageAccount', acc); if (!r) return { err: `Storage account ${acc} not found.` }; return res(addChild(env, 'storageAccount', acc, r.resourceGroup, 'fileShares', { name, quotaGiB: A(args, 'quota'), tier: A(args, 'access-tier') || 'TransactionOptimized' })); },
    'storage share create': ({ env, args, name, res }) => { const acc = A(args, 'account-name'); const r = findRes(env, 'storageAccount', acc); if (!r) return { err: `Storage account ${acc} not found.` }; return res(addChild(env, 'storageAccount', acc, r.resourceGroup, 'fileShares', { name, quotaGiB: A(args, 'quota') })); },
    'network vnet create': ({ env, args, name, rg, loc, tags, res }) => { const p = {}; const ap = A(args, 'address-prefixes', 'address-prefix'); if (ap) p.addressSpace = list(ap); const sn = A(args, 'subnet-name'); const sp = A(args, 'subnet-prefixes', 'subnet-prefix'); if (sn) p.subnets = [{ name: sn, prefix: list(sp || '10.0.0.0/24')[0] }]; const dns = A(args, 'dns-servers'); if (dns) p.dnsServers = list(dns); return res(createResource(env, 'vnet', { name, resourceGroup: rg, location: loc, tags, props: p })); },
    'network vnet update': ({ env, args, name, rg, res }) => { const p = {}; const ap = A(args, 'address-prefixes'); if (ap) p.addressSpace = list(ap); const dns = A(args, 'dns-servers'); if (dns) p.dnsServers = list(dns); return res(updateResource(env, 'vnet', name, rg, { props: p })); },
    'network vnet delete': ({ env, name, rg, res }) => res(deleteResource(env, 'vnet', name, rg)),
    'network vnet list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'vnet' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, ResourceGroup: r.resourceGroup, Location: r.location, AddressSpace: r.props.addressSpace.join(', '), Subnets: r.props.subnets.map(s => `${s.name}(${s.prefix})`).join(' ') }))) }),
    'network vnet show': ({ env, needRes }) => { const r = needRes('vnet'); return r ? { out: showRes(env, r) } : { err: 'Virtual network not found.' }; },
    'network vnet subnet create': ({ env, args, name, rg, res }) => res(addChild(env, 'vnet', A(args, 'vnet-name'), rg, 'subnets', subnetArgs(args, name, true))),
    'network vnet subnet update': ({ env, args, name, rg, res }) => res(updateChild(env, 'vnet', A(args, 'vnet-name'), rg, 'subnets', name, subnetArgs(args, name, false))),
    'network vnet subnet delete': ({ env, args, name, rg, res }) => res(removeChild(env, 'vnet', A(args, 'vnet-name'), rg, 'subnets', name)),
    'network vnet subnet list': ({ env, args, rg }) => { const v = findRes(env, 'vnet', A(args, 'vnet-name'), rg); return v ? { out: table(v.props.subnets.map(s => ({ Name: s.name, AddressPrefix: s.prefix, NSG: s.nsg || '', RouteTable: s.routeTable || '', NatGateway: s.natGateway || '', ServiceEndpoints: (s.serviceEndpoints || []).join(',') }))) } : { err: 'Virtual network not found.' }; },
    'network vnet peering create': ({ env, args, name, rg, res }) => { const remote = String(A(args, 'remote-vnet') || ''); const remoteName = remote.split('/').pop(); return res(addChild(env, 'vnet', A(args, 'vnet-name'), rg, 'peerings', { name, remoteVnet: remoteName, allowVnetAccess: args['allow-vnet-access'] === undefined ? true : yesNo(args['allow-vnet-access']) !== false, allowForwardedTraffic: args['allow-forwarded-traffic'] !== undefined && yesNo(args['allow-forwarded-traffic']) !== false, allowGatewayTransit: args['allow-gateway-transit'] !== undefined && yesNo(args['allow-gateway-transit']) !== false, useRemoteGateways: args['use-remote-gateways'] !== undefined && yesNo(args['use-remote-gateways']) !== false })); },
    'network vnet peering list': ({ env, args, rg }) => { const v = findRes(env, 'vnet', A(args, 'vnet-name'), rg); if (!v) return { err: 'Virtual network not found.' }; return { out: table(v.props.peerings.map(p => ({ Name: p.name, Remote: p.remoteVnet, State: peeringState(env, v, p), AllowForwardedTraffic: p.allowForwardedTraffic, AllowGatewayTransit: p.allowGatewayTransit, UseRemoteGateways: p.useRemoteGateways }))) }; },
    'network vnet peering delete': ({ env, args, name, rg, res }) => res(removeChild(env, 'vnet', A(args, 'vnet-name'), rg, 'peerings', name)),
    'network nsg create': ({ env, name, rg, loc, tags, res }) => res(createResource(env, 'nsg', { name, resourceGroup: rg, location: loc, tags })),
    'network nsg delete': ({ env, name, rg, res }) => res(deleteResource(env, 'nsg', name, rg)),
    'network nsg list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'nsg' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, ResourceGroup: r.resourceGroup, Location: r.location, Rules: r.props.rules.length }))) }),
    'network nsg rule create': ({ env, args, name, rg, res }) => res(addChild(env, 'nsg', A(args, 'nsg-name'), rg, 'rules', nsgRuleArgs(args, name))),
    'network nsg rule update': ({ env, args, name, rg, res }) => res(updateChild(env, 'nsg', A(args, 'nsg-name'), rg, 'rules', name, nsgRuleArgs(args, name, true))),
    'network nsg rule delete': ({ env, args, name, rg, res }) => res(removeChild(env, 'nsg', A(args, 'nsg-name'), rg, 'rules', name)),
    'network nsg rule list': ({ env, args, rg }) => { const n = findRes(env, 'nsg', A(args, 'nsg-name'), rg); return n ? { out: table(n.props.rules.slice().sort((a, b) => a.priority - b.priority).map(r => ({ Name: r.name, Priority: r.priority, Direction: r.direction, Access: r.access, Protocol: r.protocol, Source: r.source, DestPorts: r.destinationPorts }))) } : { err: 'NSG not found.' }; },
    'network public-ip create': ({ env, args, name, rg, loc, tags, res }) => { const sku = A(args, 'sku'); if (sku && eqi(sku, 'Basic')) return { err: '(BadRequest) Basic SKU public IP addresses were retired on 30 September 2025. Use --sku Standard.' }; const z = A(args, 'zone', 'z'); return res(createResource(env, 'publicIp', { name, resourceGroup: rg, location: loc, tags, props: { sku: 'Standard', allocation: 'Static', zones: z ? (Array.isArray(z) && z.length === 3 ? 'Zone-redundant' : String(Array.isArray(z) ? z[0] : z)) : 'Zone-redundant', dnsLabel: A(args, 'dns-name') || '', tier: A(args, 'tier') || 'Regional' } })); },
    'network public-ip delete': ({ env, name, rg, res }) => res(deleteResource(env, 'publicIp', name, rg)),
    'network route-table create': ({ env, args, name, rg, loc, tags, res }) => res(createResource(env, 'routeTable', { name, resourceGroup: rg, location: loc, tags, props: args['disable-bgp-route-propagation'] !== undefined ? { propagateGatewayRoutes: !yesNo(args['disable-bgp-route-propagation'] === true ? 'true' : args['disable-bgp-route-propagation']) } : {} })),
    'network route-table route create': ({ env, args, name, rg, res }) => res(addChild(env, 'routeTable', A(args, 'route-table-name'), rg, 'routes', { name, addressPrefix: A(args, 'address-prefix'), nextHopType: A(args, 'next-hop-type'), nextHopIp: A(args, 'next-hop-ip-address') || '' })),
    'network nat gateway create': ({ env, args, name, rg, loc, tags, res }) => res(createResource(env, 'natGateway', { name, resourceGroup: rg, location: loc, tags, props: { publicIp: (A(args, 'public-ip-addresses') || '').toString().split('/').pop(), idleTimeout: A(args, 'idle-timeout') } })),
    'network bastion create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'bastion', { name, resourceGroup: rg, location: loc, props: { vnet: A(args, 'vnet-name'), publicIp: A(args, 'public-ip-address'), sku: A(args, 'sku') || 'Basic', nativeClient: yesNo(A(args, 'enable-tunneling')) === true } })),
    'network private-dns zone create': ({ env, name, rg, res }) => res(createResource(env, 'privateDnsZone', { name, resourceGroup: rg })),
    'network private-dns link vnet create': ({ env, args, name, rg, res }) => res(addChild(env, 'privateDnsZone', A(args, 'zone-name', 'z'), rg, 'vnetLinks', { name, vnet: String(A(args, 'virtual-network', 'v') || '').split('/').pop(), autoRegistration: yesNo(A(args, 'registration-enabled', 'e')) === true })),
    'network private-dns record-set a add-record': ({ env, args, rg, res }) => res(addChild(env, 'privateDnsZone', A(args, 'zone-name', 'z'), rg, 'records', { name: A(args, 'record-set-name', 'n'), type: 'A', value: A(args, 'ipv4-address', 'a') })),
    'network dns zone create': ({ env, name, rg, res }) => res(createResource(env, 'dnsZone', { name, resourceGroup: rg })),
    'network dns record-set a add-record': ({ env, args, rg, res }) => res(addChild(env, 'dnsZone', A(args, 'zone-name', 'z'), rg, 'records', { name: A(args, 'record-set-name', 'n'), type: 'A', value: A(args, 'ipv4-address', 'a') })),
    'network dns record-set cname set-record': ({ env, args, rg, res }) => res(addChild(env, 'dnsZone', A(args, 'zone-name', 'z'), rg, 'records', { name: A(args, 'record-set-name', 'n'), type: 'CNAME', value: A(args, 'cname', 'c') })),
    'vm create': ({ env, args, name, rg, loc, tags, res }) => {
      const img = String(A(args, 'image') || 'Ubuntu2404');
      const imgMap = { ubuntu2404: 'Ubuntu Server 24.04 LTS', ubuntu2204: 'Ubuntu Server 22.04 LTS', 'canonical:ubuntu-24_04-lts:server:latest': 'Ubuntu Server 24.04 LTS', debian11: 'Debian 12', debian12: 'Debian 12', rhel: 'Red Hat Enterprise Linux 9', win2025datacenter: 'Windows Server 2025 Datacenter', win2022datacenter: 'Windows Server 2022 Datacenter', win2022azureeditioncore: 'Windows Server 2022 Datacenter: Azure Edition', win2022azureedition: 'Windows Server 2022 Datacenter: Azure Edition' };
      const z = A(args, 'zone', 'z');
      const avset = A(args, 'availability-set');
      const pip = A(args, 'public-ip-address');
      const p = {
        image: imgMap[lc(img)] || VM_IMAGES.find(x => eqi(x, img)) || img,
        size: A(args, 'size') || 'Standard_D2s_v5', adminUsername: A(args, 'admin-username') || 'azureuser',
        authType: A(args, 'admin-password') ? 'Password' : 'SSH public key',
        vnet: A(args, 'vnet-name'), subnet: A(args, 'subnet'),
        availabilityOption: z ? 'Availability zone' : avset ? 'Availability set' : 'No infrastructure redundancy required', zone: z ? String(z) : '', availabilitySet: avset || '',
        publicIp: pip === undefined || pip === '' || pip === true ? '' : pip, nicNsg: A(args, 'nsg') === '' ? 'None' : A(args, 'nsg') ? 'Advanced' : 'Basic', nicNsgRef: A(args, 'nsg') || '',
        osDiskType: A(args, 'storage-sku') || 'Premium_LRS', encryptionAtHost: yesNo(A(args, 'encryption-at-host')) === true,
        systemAssignedIdentity: args['assign-identity'] !== undefined, securityType: lc(A(args, 'security-type')) === 'standard' ? 'Standard' : 'Trusted launch virtual machines',
        licenseType: A(args, 'license-type') || 'None', spot: lc(A(args, 'priority')) === 'spot',
      };
      if (!p.vnet) return { err: 'This simulator requires --vnet-name and --subnet (existing network) for az vm create.' };
      return res(createResource(env, 'vm', { name, resourceGroup: rg, location: loc, tags, props: p }));
    },
    'vm delete': ({ env, name, rg, res }) => res(deleteResource(env, 'vm', name, rg)),
    'vm list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'vm' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, ResourceGroup: r.resourceGroup, Location: r.location, Size: r.props.size, Zone: r.props.zone || '', PowerState: r.props.powerState }))) }),
    'vm show': ({ env, needRes }) => { const r = needRes('vm'); return r ? { out: showRes(env, r) } : { err: 'VM not found.' }; },
    'vm start': ({ env, name, rg, res }) => res(vmPower(env, name, rg, 'start')),
    'vm stop': ({ env, name, rg, res }) => res(vmPower(env, name, rg, 'stop')),
    'vm deallocate': ({ env, name, rg, res }) => res(vmPower(env, name, rg, 'deallocate')),
    'vm restart': ({ env, name, rg, res }) => res(vmPower(env, name, rg, 'restart')),
    'vm resize': ({ env, args, name, rg, res }) => res(updateResource(env, 'vm', name, rg, { props: { size: A(args, 'size') } })),
    'vm update': ({ env, args, name, rg, res }) => { const p = {}; const set = args.set ? (Array.isArray(args.set) ? args.set : [args.set]) : []; set.forEach(s => { const m = /^([^=]+)=(.*)$/.exec(s); if (m && /encryptionAtHost/i.test(m[1])) p.encryptionAtHost = m[2]; if (m && /licenseType/i.test(m[1])) p.licenseType = m[2]; }); return res(updateResource(env, 'vm', name, rg, { props: p })); },
    'vm identity assign': ({ env, name, rg, res }) => res(updateResource(env, 'vm', name, rg, { props: { systemAssignedIdentity: true } })),
    'vm auto-shutdown': ({ env, args, name, rg, res }) => res(updateResource(env, 'vm', name, rg, { props: args.off ? { autoShutdown: false } : { autoShutdown: true, autoShutdownTime: String(A(args, 'time') || '1900').replace(/^(\d\d)(\d\d)$/, '$1:$2') } })),
    'vm disk attach': ({ env, args, rg, res }) => { const vmName = A(args, 'vm-name'); const vm = findRes(env, 'vm', vmName, rg); if (!vm) return { err: 'VM not found.' }; return res(addChild(env, 'vm', vmName, rg, 'dataDisks', { name: A(args, 'name', 'n'), sizeGiB: A(args, 'size-gb') || 128, sku: A(args, 'sku') || 'Premium_LRS', lun: A(args, 'lun') !== undefined ? A(args, 'lun') : vm.props.dataDisks.length, caching: A(args, 'caching') || 'ReadOnly' })); },
    'vm extension set': ({ env, args, rg, res }) => res(addChild(env, 'vm', A(args, 'vm-name'), rg, 'extensions', { name: A(args, 'name', 'n'), publisher: A(args, 'publisher') || '', settings: A(args, 'settings') !== undefined ? (Array.isArray(A(args, 'settings')) ? A(args, 'settings').join(' ') : String(A(args, 'settings'))) : '' })),
    'vm availability-set create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'availabilitySet', { name, resourceGroup: rg, location: loc, props: { faultDomains: A(args, 'platform-fault-domain-count'), updateDomains: A(args, 'platform-update-domain-count') } })),
    'vmss create': ({ env, args, name, rg, loc, res }) => { const z = A(args, 'zones', 'z'); return res(createResource(env, 'vmss', { name, resourceGroup: rg, location: loc, props: { size: A(args, 'vm-sku') || 'Standard_D2s_v5', instanceCount: A(args, 'instance-count') || 2, orchestrationMode: A(args, 'orchestration-mode') || 'Flexible', zones: z ? list(z) : [], vnet: A(args, 'vnet-name'), subnet: A(args, 'subnet'), loadBalancer: A(args, 'lb') ? String(A(args, 'lb')).split('/').pop() : undefined, upgradePolicy: A(args, 'upgrade-policy-mode') } })); },
    'vmss scale': ({ env, args, name, rg, res }) => res(updateResource(env, 'vmss', name, rg, { props: { instanceCount: A(args, 'new-capacity') } })),
    'appservice plan create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'appServicePlan', { name, resourceGroup: rg, location: loc, props: { sku: A(args, 'sku') || 'B1', os: args['is-linux'] ? 'Linux' : 'Windows', instances: A(args, 'number-of-workers') || 1, zoneRedundant: args['zone-redundant'] !== undefined } })),
    'appservice plan update': ({ env, args, name, rg, res }) => res(updateResource(env, 'appServicePlan', name, rg, { props: props(args, { sku: 'sku', 'number-of-workers': 'instances' }) })),
    'webapp create': ({ env, args, name, rg, res }) => { const plan = findRes(env, 'appServicePlan', A(args, 'plan', 'p'), rg); return res(createResource(env, 'webApp', { name, resourceGroup: rg, location: plan ? plan.location : undefined, props: { plan: A(args, 'plan', 'p'), runtime: A(args, 'runtime', 'r') ? mapRuntime(A(args, 'runtime', 'r')) : undefined } })); },
    'webapp update': ({ env, args, name, rg, res }) => res(updateResource(env, 'webApp', name, rg, { props: props(args, { 'https-only': 'httpsOnly' }) })),
    'webapp deployment slot create': ({ env, args, rg, res }) => res(addChild(env, 'webApp', A(args, 'name', 'n'), rg, 'slots', { name: A(args, 'slot', 's'), cloneFrom: A(args, 'configuration-source') ? 'production' : 'Do not clone settings' })),
    'webapp config appsettings set': ({ env, args, name, rg, res }) => { const s = A(args, 'settings'); const arr = Array.isArray(s) ? s : [s]; let last; for (const kv of arr) { const i = String(kv).indexOf('='); last = addChild(env, 'webApp', name, rg, 'appSettings', { name: kv.slice(0, i), value: kv.slice(i + 1) }); if (!last.ok) break; } return res(last || fail('No settings given.')); },
    'webapp identity assign': ({ env, name, rg, res }) => res(updateResource(env, 'webApp', name, rg, { props: { systemAssignedIdentity: true } })),
    'keyvault create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'keyVault', { name, resourceGroup: rg, location: loc, props: { sku: A(args, 'sku') ? (lc(A(args, 'sku')) === 'premium' ? 'Premium' : 'Standard') : 'Standard', purgeProtection: args['enable-purge-protection'] !== undefined && yesNo(args['enable-purge-protection']) !== false, softDeleteDays: A(args, 'retention-days') || 90, permissionModel: yesNo(A(args, 'enable-rbac-authorization')) === false ? 'Vault access policy' : 'Azure role-based access control' } })),
    'keyvault secret set': ({ env, args, name, res }) => { const v = findRes(env, 'keyVault', A(args, 'vault-name')); if (!v) return { err: 'Vault not found.' }; return res(addChild(env, 'keyVault', v.name, v.resourceGroup, 'secrets', { name, value: A(args, 'value') })); },
    'identity create': ({ env, name, rg, loc, res }) => res(createResource(env, 'userAssignedIdentity', { name, resourceGroup: rg, location: loc })),
    'monitor log-analytics workspace create': ({ env, args, rg, loc, res }) => res(createResource(env, 'logAnalytics', { name: A(args, 'workspace-name', 'name', 'n'), resourceGroup: rg, location: loc, props: { retentionDays: A(args, 'retention-time') } })),
    'monitor action-group create': ({ env, args, name, rg, res }) => { const r = createResource(env, 'actionGroup', { name, resourceGroup: rg, props: { shortName: A(args, 'short-name') || name.slice(0, 12) } }); if (!r.ok) return res(r); const act = A(args, 'action', 'a'); if (act) { const a = Array.isArray(act) ? act : [act]; if (lc(a[0]) === 'email') addChild(env, 'actionGroup', name, rg, 'receivers', { name: a[1], type: 'Email', value: a[2] }); } return res(r); },
    'backup vault create': ({ env, name, rg, loc, res }) => res(createResource(env, 'recoveryVault', { name, resourceGroup: rg, location: loc })),
    'backup vault backup-properties set': ({ env, args, name, rg, res }) => { const p = {}; const sr = A(args, 'backup-storage-redundancy'); if (sr) p.storageRedundancy = sr; if (args['cross-region-restore-flag'] !== undefined) p.crossRegionRestore = yesNo(A(args, 'cross-region-restore-flag')); if (A(args, 'soft-delete-feature-state')) p.softDelete = lc(A(args, 'soft-delete-feature-state')) === 'disable' ? 'Disabled' : 'Enabled'; return res(updateResource(env, 'recoveryVault', name, rg, { props: p })); },
    'backup protection enable-for-vm': ({ env, args, rg, res }) => res(addChild(env, 'recoveryVault', A(args, 'vault-name', 'v'), rg, 'protectedItems', { name: A(args, 'vm'), workload: 'Azure Virtual Machine', policy: A(args, 'policy-name', 'p') || 'EnhancedPolicy' })),
    'sql server create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'sqlServer', { name, resourceGroup: rg, location: loc, props: { authentication: args['enable-ad-only-auth'] ? 'Use Microsoft Entra-only authentication' : A(args, 'admin-user', 'u') ? 'Use SQL authentication' : undefined } })),
    'sql db create': ({ env, args, name, rg, res }) => { const srv = findRes(env, 'sqlServer', A(args, 'server', 's'), rg); return res(createResource(env, 'sqlDatabase', { name, resourceGroup: rg, location: srv ? srv.location : undefined, props: { server: A(args, 'server', 's'), sku: A(args, 'service-objective') || undefined, zoneRedundant: yesNo(A(args, 'zone-redundant', 'z')) === true, backupRedundancy: A(args, 'backup-storage-redundancy') ? ({ local: 'Locally-redundant', zone: 'Zone-redundant', geo: 'Geo-redundant', geozone: 'Geo-zone-redundant' })[lc(A(args, 'backup-storage-redundancy'))] : undefined } })); },
    'acr create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'containerRegistry', { name, resourceGroup: rg, location: loc, props: { sku: A(args, 'sku') ? A(args, 'sku')[0].toUpperCase() + A(args, 'sku').slice(1).toLowerCase() : 'Standard', adminUser: args['admin-enabled'] !== undefined && yesNo(args['admin-enabled']) !== false } })),
    'container create': ({ env, args, name, rg, loc, res }) => res(createResource(env, 'containerInstance', { name, resourceGroup: rg, location: loc, props: { image: A(args, 'image'), cpu: A(args, 'cpu'), memoryGb: A(args, 'memory'), os: A(args, 'os-type') || 'Linux', dnsLabel: A(args, 'dns-name-label') || '', ports: A(args, 'ports') ? list(A(args, 'ports')) : undefined, restartPolicy: A(args, 'restart-policy'), networking: A(args, 'ip-address') && lc(A(args, 'ip-address')) === 'public' ? 'Public' : A(args, 'vnet') ? 'Private' : 'Public', identity: lastSeg(A(args, 'assign-identity')), registryIdentity: lastSeg(A(args, 'acr-identity')) } })),
    'role assignment create': ({ env, args, rg, res }) => res(assignRole(env, { principal: A(args, 'assignee', 'assignee-object-id'), role: A(args, 'role'), scope: A(args, 'scope') || (rg ? `rg:${rg}` : 'sub') })),
    'role assignment delete': ({ env, args, rg, res }) => res(removeRoleBy(env, A(args, 'assignee'), A(args, 'role'), A(args, 'scope') || (rg ? `rg:${rg}` : undefined))),
    'role assignment list': ({ env, args, rg }) => { const sc = A(args, 'scope') ? normalizeScope(env, A(args, 'scope')) : rg ? `rg:${rg}` : null; const who = A(args, 'assignee'); return { out: table(env.roleAssignments.filter(a => (!sc || a.scope === canonicalScope(env, sc)) && (!who || eqi(a.principal, who))).map(a => ({ Principal: a.principal, Role: a.role, Scope: describeScope(env, a.scope) }))) }; },
    'role definition list': () => ({ out: table(ROLES.map(r => ({ RoleName: r[0], Description: r[1] }))) }),
    'lock create': ({ env, args, name, rg, res }) => { const rn = A(args, 'resource', 'resource-name'); const rt = A(args, 'resource-type'); let scope = rg ? `rg:${rg}` : 'sub'; if (rn) { const r = env.resources.find(x => eqi(x.name, rn) && (!rg || eqi(x.resourceGroup, rg)) && (!rt || eqi(T[x.type].provider, rt))); if (!r) return { err: `Resource ${rn} not found.` }; scope = scopeOf(r); } return res(createLock(env, { name, level: A(args, 'lock-type', 't'), scope, notes: A(args, 'notes') })); },
    'lock delete': ({ env, name, rg, res }) => { const l = env.locks.find(x => eqi(x.name, name) && (!rg || x.scope === `rg:${rg}` || x.scope.includes(`:${rg}:`))); return res(l ? removeLock(env, l.id) : fail(`Lock ${name} not found.`)); },
    'lock list': ({ env }) => ({ out: table(env.locks.map(l => ({ Name: l.name, Level: l.level, Scope: describeScope(env, l.scope) }))) }),
    'policy assignment create': ({ env, args, name, rg, res }) => { let params = {}; const p = A(args, 'params', 'p'); if (p) { try { const o = JSON.parse(Array.isArray(p) ? p.join(' ') : p); Object.entries(o).forEach(([k, v]) => { params[k] = v && typeof v === 'object' && 'value' in v ? v.value : v; }); } catch (e) { return { err: 'ERROR: --params must be JSON, e.g. \'{"listOfAllowedLocations":{"value":["westeurope"]}}\'' }; } } return res(assignPolicy(env, { name, policy: A(args, 'policy'), scope: A(args, 'scope') || (rg ? `rg:${rg}` : 'sub'), params, enforcement: lc(A(args, 'enforcement-mode')) === 'donotenforce' ? 'Disabled' : 'Default', identity: A(args, 'mi-system-assigned', 'assign-identity', 'system-assigned') !== undefined ? 'SystemAssigned' : undefined, identityLocation: A(args, 'location', 'l'), role: A(args, 'role'), identityScope: A(args, 'identity-scope') })); },
    'policy assignment list': ({ env }) => ({ out: table(env.policyAssignments.map(a => ({ Name: a.name, Policy: a.policyName, Scope: describeScope(env, a.scope), Enforcement: a.enforcement }))) }),
    'policy assignment delete': ({ env, name, res }) => res(removePolicy(env, name)),
    'policy definition list': () => ({ out: table(POLICIES.map(p => ({ Name: p.id, DisplayName: p.name, Effect: p.effect }))) }),
    'ad user create': ({ env, args, res }) => res(createUser(env, { displayName: A(args, 'display-name'), upn: A(args, 'user-principal-name'), department: A(args, 'department') || '', jobTitle: A(args, 'job-title') || '', accountEnabled: args['account-enabled'] === undefined ? true : yesNo(args['account-enabled']) !== false })),
    'ad user list': ({ env }) => ({ out: table(env.users.map(u => ({ UserPrincipalName: u.upn, DisplayName: u.displayName, Department: u.department, UserType: u.userType, Enabled: u.accountEnabled }))) }),
    'ad user update': ({ env, args, res }) => { const id = A(args, 'id'); const p = {}; if (A(args, 'display-name')) p.displayName = A(args, 'display-name'); if (args['account-enabled'] !== undefined) p.accountEnabled = yesNo(args['account-enabled']); return res(updateUser(env, id, p)); },
    'ad user delete': ({ env, args, res }) => res(deleteUser(env, A(args, 'id'))),
    'ad group create': ({ env, args, res }) => res(createGroup(env, { name: A(args, 'display-name'), description: A(args, 'description') || '' })),
    'ad group list': ({ env }) => ({ out: table(env.groups.map(g => ({ DisplayName: g.name, Type: g.type, Membership: g.membership, Members: g.members.length }))) }),
    'ad group member add': ({ env, args, res }) => res(addMember(env, A(args, 'group', 'g'), A(args, 'member-id'))),
    'ad group member remove': ({ env, args, res }) => res(removeMember(env, A(args, 'group', 'g'), A(args, 'member-id'))),
    'ad group member list': ({ env, args }) => { const g = findGroup(env, A(args, 'group', 'g')); return g ? { out: table(g.members.map(m => ({ Member: m }))) } : { err: 'Group not found.' }; },
    'ad group delete': ({ env, args, res }) => res(deleteGroup(env, A(args, 'group', 'g'))),
    // ---- added for AZ-104 labs (additive) ----
    // az rest: the subset of Microsoft Graph / ARM calls an administrator needs when az has no dedicated command
    // (user attributes such as department, dynamic groups, budgets with notifications).
    'rest': ({ env, args, res }) => restCall(env, args, res),
    'consumption budget create': ({ env, args, rg, res }) => {
      const name = A(args, 'budget-name', 'n');
      const grain = { monthly: 'Monthly', quarterly: 'Quarterly', annually: 'Annually' }[lc(A(args, 'time-grain') || 'monthly')];
      if (!grain) return { err: 'ERROR: --time-grain must be monthly, quarterly or annually.' };
      if (A(args, 'amount') === undefined) return { err: 'ERROR: --amount is required.' };
      return res(upsertBudget(env, name, rg, { amount: A(args, 'amount'), resetPeriod: grain }));
    },
    // ---- added for AZ-305 design labs (additive) ----
    'account management-group create': ({ env, args, name, res }) => res(createManagementGroup(env, { name, displayName: A(args, 'display-name', 'd'), parent: A(args, 'parent', 'p') })),
    'account management-group update': ({ env, args, name, res }) => res(updateManagementGroup(env, name, { displayName: A(args, 'display-name', 'd'), parent: A(args, 'parent', 'p') })),
    'account management-group delete': ({ env, name, res }) => res(deleteManagementGroup(env, name)),
    'account management-group list': ({ env }) => ({ out: table((env.managementGroups || []).map(g => ({ Name: g.name, DisplayName: g.displayName || g.name, Parent: g.parent || '', Subscriptions: (g.subscriptions || []).join(', ') }))) }),
    'account management-group subscription add': ({ env, args, name, res }) => res(moveSubscription(env, name, A(args, 'subscription'))),
    'keyvault update': ({ env, args, name, rg, res }) => { const v = findRes(env, 'keyVault', name, rg); if (!v) return { err: 'Vault not found.' }; const p = {}; if (args['enable-purge-protection'] !== undefined) p.purgeProtection = yesNo(args['enable-purge-protection']) !== false; if (args['enable-rbac-authorization'] !== undefined) p.permissionModel = yesNo(args['enable-rbac-authorization']) === false ? 'Vault access policy' : 'Azure role-based access control'; if (A(args, 'public-network-access')) p.publicNetworkAccess = lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'All networks'; return res(updateResource(env, 'keyVault', v.name, v.resourceGroup, { props: p })); },
    'network lb create': ({ env, args, name, rg, loc, tags, res }) => { const sku = A(args, 'sku') || 'Standard'; if (eqi(sku, 'Basic')) return { err: '(BadRequest) Basic SKU load balancers were retired on 30 September 2025. Use --sku Standard.' }; const pip = A(args, 'public-ip-address'); const pool = A(args, 'backend-pool-name'); return res(createResource(env, 'loadBalancer', { name, resourceGroup: rg, location: loc, tags, props: { sku, type: pip ? 'Public' : 'Internal', frontendPublicIp: pip ? String(pip).split('/').pop() : '', frontendVnet: pip ? '' : A(args, 'vnet-name'), frontendSubnet: pip ? '' : A(args, 'subnet'), backendPools: pool ? [{ name: pool }] : [] } })); },
    'network lb address-pool create': ({ env, args, name, rg, res }) => res(addChild(env, 'loadBalancer', A(args, 'lb-name'), rg, 'backendPools', { name })),
    'network lb probe create': ({ env, args, name, rg, res }) => res(addChild(env, 'loadBalancer', A(args, 'lb-name'), rg, 'probes', { name, protocol: String(A(args, 'protocol') || 'Tcp').toUpperCase(), port: A(args, 'port'), path: A(args, 'path') || '/', interval: A(args, 'interval') })),
    'network lb rule create': ({ env, args, name, rg, res }) => res(addChild(env, 'loadBalancer', A(args, 'lb-name'), rg, 'rules', { name, protocol: ({ tcp: 'TCP', udp: 'UDP', all: 'All' })[lc(A(args, 'protocol') || 'tcp')] || A(args, 'protocol'), frontendPort: A(args, 'frontend-port'), backendPort: A(args, 'backend-port'), backendPool: A(args, 'backend-pool-name') || '', probe: A(args, 'probe-name', 'probe') || '', floatingIp: yesNo(A(args, 'floating-ip')) === true, disableOutboundSnat: yesNo(A(args, 'disable-outbound-snat')) === true, ...(A(args, 'idle-timeout') !== undefined ? { idleTimeout: A(args, 'idle-timeout') } : {}) })),
    'network bastion update': ({ env, args, name, rg, res }) => { const p = {}; if (A(args, 'sku')) p.sku = A(args, 'sku'); if (args['enable-tunneling'] !== undefined) p.nativeClient = yesNo(args['enable-tunneling']) !== false; if (A(args, 'scale-units')) p.scaleUnits = A(args, 'scale-units'); return res(updateResource(env, 'bastion', name, rg, { props: p })); },
    'monitor autoscale create': ({ env, args, rg, res }) => { const r = resolveTarget(env, A(args, 'resource'), rg, ['vmss', 'appServicePlan']); if (!r) return { err: 'Target resource not found. Use --resource <name or resource ID> of a scale set or App Service plan.' }; const min = A(args, 'min-count'); const max = A(args, 'max-count'); const count = A(args, 'count'); if (r.type === 'vmss') return res(updateResource(env, 'vmss', r.name, r.resourceGroup, { props: { scalingPolicy: 'Autoscaling', minInstances: min, maxInstances: max, ...(count !== undefined ? { instanceCount: count } : {}) } })); return res(updateResource(env, 'appServicePlan', r.name, r.resourceGroup, { props: { autoscale: 'Rules Based', ...(count !== undefined ? { instances: count } : {}) } })); },
    'monitor metrics alert create': ({ env, args, name, rg, res }) => {
      const r = resolveTarget(env, A(args, 'scopes'), rg, ['vm', 'storageAccount', 'webApp', 'appServicePlan', 'sqlDatabase', 'vmss']);
      if (!r) return { err: 'Target resource not found. Use --scopes <resource ID or name>.' };
      const m = /^\s*(avg|average|max|maximum|min|minimum|total|count)\s+(.+?)\s*(>=|<=|>|<)\s*([\d.]+)\s*$/i.exec(String(A(args, 'condition') || ''));
      if (!m) return { err: 'ERROR: --condition must look like "avg Percentage CPU > 80".' };
      const agg = { avg: 'Average', average: 'Average', max: 'Maximum', maximum: 'Maximum', min: 'Minimum', minimum: 'Minimum', total: 'Total', count: 'Count' }[lc(m[1])];
      const op = { '>': 'Greater than', '>=': 'Greater than or equal to', '<': 'Less than', '<=': 'Less than or equal to' }[m[3]];
      const ws = lc(A(args, 'window-size') || '5m');
      const win = { '5m': '1 minute / 5 minutes', '15m': '5 minutes / 15 minutes', '1h': '15 minutes / 1 hour', '6h': '1 hour / 6 hours' }[ws] || '1 minute / 5 minutes';
      const sev = A(args, 'severity');
      const ag = A(args, 'action', 'actions', 'a');
      return res(createResource(env, 'metricAlert', { name, resourceGroup: rg, props: { targetType: r.type, target: r.name, signal: m[2], aggregation: agg, operator: op, threshold: m[4], window: win, severity: sev !== undefined ? T.metricAlert.fields.find(f => f.k === 'severity').options.find(o => o.startsWith(String(sev))) : undefined, actionGroup: ag ? String(Array.isArray(ag) ? ag[0] : ag).split('/').pop() : undefined, enabled: args.disabled === undefined ? true : yesNo(args.disabled) === false } }));
    },
    'backup policy create': ({ env, args, name, rg, res }) => {
      const vault = A(args, 'vault-name', 'v');
      let o;
      try { const raw = A(args, 'policy'); o = JSON.parse(Array.isArray(raw) ? raw.join(' ') : raw); } catch (e) { return { err: 'ERROR: --policy must be JSON (the policy object, e.g. from az backup policy get-default-for-vm).' }; }
      const p = o.properties || o;
      const sp = p.schedulePolicy || {};
      const rp = p.retentionPolicy || {};
      const cnt = s => (s && s.retentionDuration ? s.retentionDuration.count : (s && s.retentionTimes ? undefined : undefined));
      const wl = { vm: 'Azure Virtual Machine', azurefileshare: 'Azure File Share', mssql: 'SQL Server in Azure VM', saphana: 'SAP HANA in Azure VM' }[lc(A(args, 'workload-type') || 'VM')] || 'Azure Virtual Machine';
      const d = {
        name, workload: p.workload || wl,
        policySubType: p.policySubType || (lc(p.policyType) === 'v2' || sp.schedulePolicyType === 'SimpleSchedulePolicyV2' ? 'Enhanced' : 'Standard'),
        frequency: p.frequency || sp.scheduleRunFrequency || 'Daily',
        hourlyInterval: p.hourlyInterval !== undefined ? String(p.hourlyInterval) : (sp.hourlySchedule && sp.hourlySchedule.interval !== undefined ? String(sp.hourlySchedule.interval) : undefined),
        instantRestoreDays: p.instantRestoreDays !== undefined ? p.instantRestoreDays : p.instantRpRetentionRangeInDays,
        dailyRetentionDays: p.dailyRetentionDays !== undefined ? p.dailyRetentionDays : cnt(rp.dailySchedule),
        weeklyRetentionWeeks: p.weeklyRetentionWeeks !== undefined ? p.weeklyRetentionWeeks : (cnt(rp.weeklySchedule) || 0),
        monthlyRetentionMonths: p.monthlyRetentionMonths !== undefined ? p.monthlyRetentionMonths : (cnt(rp.monthlySchedule) || 0),
        yearlyRetentionYears: p.yearlyRetentionYears !== undefined ? p.yearlyRetentionYears : (cnt(rp.yearlySchedule) || 0),
      };
      if (p.time) d.time = p.time;
      Object.keys(d).forEach(k => { if (d[k] === undefined) delete d[k]; });
      return res(addChild(env, 'recoveryVault', vault, rg, 'policies', d));
    },
    'sql failover-group create': ({ env, args, name, rg, res }) => { const srv = A(args, 'server', 's'); const dbs = A(args, 'add-db'); return res(addChild(env, 'sqlServer', srv, rg, 'failoverGroups', { name, partnerServer: String(A(args, 'partner-server') || '').split('/').pop(), databases: dbs === undefined ? [] : list(dbs), failoverPolicy: lc(A(args, 'failover-policy')) === 'manual' ? 'Manual' : 'Automatic', gracePeriodHours: A(args, 'grace-period') })); },
    'acr update': ({ env, args, name, rg, res }) => { const r = findRes(env, 'containerRegistry', name, rg); if (!r) return { err: `Registry ${name} not found.` }; const p = {}; if (A(args, 'sku')) p.sku = A(args, 'sku')[0].toUpperCase() + A(args, 'sku').slice(1).toLowerCase(); if (args['public-network-enabled'] !== undefined) p.publicNetworkAccess = yesNo(args['public-network-enabled']) === false ? 'Disabled' : 'Enabled'; if (args['admin-enabled'] !== undefined) p.adminUser = yesNo(args['admin-enabled']) !== false; return res(updateResource(env, 'containerRegistry', r.name, r.resourceGroup, { props: p })); },
    'afd profile create': ({ env, args, rg, tags, res }) => { const sku = String(A(args, 'sku') || 'Standard_AzureFrontDoor'); if (!/^(Standard|Premium)_AzureFrontDoor$/i.test(sku)) return { err: '(BadRequest) --sku must be Standard_AzureFrontDoor or Premium_AzureFrontDoor (Front Door classic cannot be created any more).' }; return res(createResource(env, 'frontDoor', { name: A(args, 'profile-name'), resourceGroup: rg, tags, props: { tier: /^premium/i.test(sku) ? 'Premium' : 'Standard' } })); },
    'afd endpoint create': ({ env, args, rg, res }) => res(updateResource(env, 'frontDoor', A(args, 'profile-name'), rg, { props: { endpoint: A(args, 'endpoint-name') } })),
    'afd origin-group create': ({ env, args, rg }) => { const fd = findRes(env, 'frontDoor', A(args, 'profile-name'), rg); if (!fd) return { err: 'Front Door profile not found.' }; return { out: json({ name: A(args, 'origin-group-name'), profile: fd.name, healthProbe: A(args, 'probe-path') || '/', provisioningState: 'Succeeded' }) }; },
    'afd origin create': ({ env, args, rg, res }) => res(addChild(env, 'frontDoor', A(args, 'profile-name'), rg, 'origins', { name: A(args, 'origin-name'), hostName: A(args, 'host-name'), priority: A(args, 'priority'), weight: A(args, 'weight'), privateLink: yesNo(A(args, 'enable-private-link')) === true })),
    'network front-door waf-policy create': ({ env, args, name, rg }) => { env.wafPolicies = env.wafPolicies || {}; const mode = lc(A(args, 'mode')) === 'detection' ? 'Detection' : 'Prevention'; env.wafPolicies[lc(name)] = { name, resourceGroup: rg, mode, sku: A(args, 'sku') || 'Premium_AzureFrontDoor' }; log(env, 'Create WAF policy', name, true); return { out: json(env.wafPolicies[lc(name)]) }; },
    'afd security-policy create': ({ env, args, rg, res }) => { const w = String(A(args, 'waf-policy') || '').split('/').pop(); if (!w) return { err: 'ERROR: --waf-policy is required.' }; const wp = (env.wafPolicies || {})[lc(w)]; return res(updateResource(env, 'frontDoor', A(args, 'profile-name'), rg, { props: { wafPolicy: wp ? wp.name : w, ...(wp ? { wafMode: wp.mode } : {}) } })); },
  };
  // Budgets: create or update (used by az consumption budget create and az rest PUT …/Microsoft.Consumption/budgets/<name>).
  function upsertBudget(env, name, rg, p) {
    if (!name) return fail('Budget name is required.');
    if (rg && !findRg(env, rg)) return fail(`Resource group ${rg} does not exist.`);
    const rgName = rg ? findRg(env, rg).name : '';
    const props = { ...p, scope: rgName || 'subscription' };
    Object.keys(props).forEach(k => { if (props[k] === undefined) delete props[k]; });
    const existing = env.resources.find(r => r.type === 'budget' && eqi(r.name, name) && eqi(r.resourceGroup, rgName));
    return existing ? updateResource(env, 'budget', existing.name, existing.resourceGroup, { props }) : createResource(env, 'budget', { name, resourceGroup: rgName || undefined, props });
  }
  function restCall(env, args, res) {
    const method = lc(A(args, 'method', 'm') || 'get');
    const url = String(A(args, 'url', 'uri', 'u') || '').replace(/\?.*$/, '').replace(/\/+$/, '');
    let body = A(args, 'body', 'b');
    let data = {};
    if (body !== undefined && body !== true) {
      if (Array.isArray(body)) body = body.join(' ');
      try { data = JSON.parse(body); } catch (e) { return { err: 'ERROR: --body must be valid JSON (wrap it in single quotes).' }; }
    }
    const graph = /^https:\/\/graph\.microsoft\.com\/(?:v1\.0|beta)\/(.+)$/i.exec(url);
    if (graph) {
      const path = graph[1];
      let m = /^users\/([^/]+)$/i.exec(path);
      if (m) {
        const id = decodeURIComponent(m[1]);
        if (method === 'get') { const u = findUser(env, id); return u ? { out: json(u) } : { err: `Not Found: user ${id} does not exist.` }; }
        if (method === 'patch') { const r = updateUser(env, id, data); return r.ok ? { out: '' } : res(r); }
      }
      if (/^users$/i.test(path) && method === 'post') return res(createUser(env, { upn: data.userPrincipalName, displayName: data.displayName, department: data.department, jobTitle: data.jobTitle, usageLocation: data.usageLocation, city: data.city, accountEnabled: data.accountEnabled !== false }));
      if (/^groups$/i.test(path) && method === 'post') {
        const types = (data.groupTypes || []).map(lc);
        const dynamic = types.includes('dynamicmembership');
        return res(createGroup(env, { name: data.displayName, description: data.description || '', type: types.includes('unified') ? 'Microsoft 365' : 'Security', membership: dynamic ? (/^\s*\(?\s*device\./i.test(data.membershipRule || '') ? 'Dynamic Device' : 'Dynamic User') : 'Assigned', rule: data.membershipRule, assignableToRoles: data.isAssignableToRole === true }));
      }
      m = /^groups\/([^/]+)$/i.exec(path);
      if (m && method === 'patch' && data.membershipRule !== undefined) return res(updateGroup(env, decodeURIComponent(m[1]), { rule: data.membershipRule }));
      return { err: 'az rest: this simulated Cloud Shell supports these Microsoft Graph calls: GET/PATCH /users/{upn}, POST /users, POST /groups, PATCH /groups/{name} (membershipRule).' };
    }
    const budget = /^https:\/\/management\.azure\.com\/subscriptions\/[^/]+(?:\/resourceGroups\/([^/]+))?\/providers\/Microsoft\.Consumption\/budgets\/([^/]+)$/i.exec(url);
    if (budget && method === 'put') {
      const p = data.properties || {};
      const grain = ['Monthly', 'Quarterly', 'Annually', 'BillingMonth', 'BillingQuarter', 'BillingAnnual'].find(g => eqi(g, p.timeGrain || 'Monthly'));
      if (!grain) return { err: '(BadRequest) properties.timeGrain must be Monthly, Quarterly, Annually, BillingMonth, BillingQuarter or BillingAnnual.' };
      if (p.amount === undefined) return { err: '(BadRequest) properties.amount is required.' };
      const notes = Object.values(p.notifications || {}).filter(n => n && n.enabled !== false);
      const n = notes[0];
      if (n && !(n.contactEmails || []).length && !(n.contactGroups || []).length && !(n.contactRoles || []).length) return { err: '(BadRequest) A notification needs at least one contact e-mail, contact group or contact role.' };
      return res(upsertBudget(env, decodeURIComponent(budget[2]), budget[1] ? decodeURIComponent(budget[1]) : '', {
        amount: p.amount, resetPeriod: grain,
        alertPercent: n ? n.threshold : undefined,
        alertEmails: n ? (n.contactEmails || []) : undefined,
        actionGroup: n && (n.contactGroups || []).length ? String(n.contactGroups[0]).split('/').pop() : undefined,
      }));
    }
    return { err: 'az rest: this simulated Cloud Shell supports Microsoft Graph user/group calls and PUT …/providers/Microsoft.Consumption/budgets/{name}.' };
  }
  // Resolves --resource / --scopes values (ARM id or plain name) to a resource of one of the given types.
  function resolveTarget(env, v, rg, types) {
    if (!v) return null;
    const s = String(Array.isArray(v) ? v[0] : v);
    const sc = normalizeScope(env, s);
    const m = /^res:([^:]+):([^:]*):(.+)$/.exec(sc);
    if (m) return env.resources.find(r => types.includes(r.type) && eqi(r.name, m[3])) || null;
    return env.resources.find(r => types.includes(r.type) && eqi(r.name, s) && (!rg || eqi(r.resourceGroup, rg))) || env.resources.find(r => types.includes(r.type) && eqi(r.name, s)) || null;
  }
  function createManagementGroup(env, d) {
    const name = String(d.name || '').trim();
    if (!/^[A-Za-z0-9._()-]{1,90}$/.test(name)) return fail('Management group IDs: up to 90 characters – letters, digits, hyphens, underscores, periods and parentheses.');
    env.managementGroups = env.managementGroups || [];
    if (env.managementGroups.some(g => eqi(g.name, name))) return fail(`Management group ${name} already exists.`);
    let parent = d.parent ? String(d.parent).split('/').pop() : '';
    if (parent && !env.managementGroups.some(g => eqi(g.name, parent))) return fail(`Parent management group ${parent} not found.`);
    if (parent) parent = env.managementGroups.find(g => eqi(g.name, parent)).name;
    const g = { name, displayName: d.displayName || name, parent, subscriptions: [] };
    env.managementGroups.push(g);
    log(env, 'Create management group', name, true);
    return done({ item: g });
  }
  function updateManagementGroup(env, name, d) {
    const g = (env.managementGroups || []).find(x => eqi(x.name, name));
    if (!g) return fail(`Management group ${name} not found.`);
    if (d.displayName !== undefined) g.displayName = String(d.displayName).trim() || g.name;
    if (d.parent !== undefined) {
      const p = d.parent ? String(d.parent).split('/').pop() : '';
      const pg = p ? env.managementGroups.find(x => eqi(x.name, p)) : null;
      if (p && !pg) return fail(`Parent management group ${p} not found.`);
      // a group can't be moved under itself or one of its own descendants
      for (let cur = pg; cur; cur = env.managementGroups.find(x => eqi(x.name, cur.parent))) if (eqi(cur.name, g.name)) return fail('A management group can\'t be moved under itself or one of its descendants.');
      g.parent = pg ? pg.name : '';
    }
    log(env, 'Update management group', g.name, true);
    return done({ item: g });
  }
  function deleteManagementGroup(env, name) {
    const g = (env.managementGroups || []).find(x => eqi(x.name, name));
    if (!g) return fail(`Management group ${name} not found.`);
    if (env.managementGroups.some(x => eqi(x.parent, g.name))) return fail(`Management group ${g.name} has child management groups. Move or delete them first.`);
    if ((g.subscriptions || []).length) return fail(`Management group ${g.name} contains subscriptions. Move them to another management group first.`);
    env.managementGroups = env.managementGroups.filter(x => x !== g);
    const scope = `mg:${g.name}`;
    env.roleAssignments = env.roleAssignments.filter(r => r.scope !== scope);
    env.policyAssignments = env.policyAssignments.filter(p => p.scope !== scope);
    log(env, 'Delete management group', g.name, true);
    return done({});
  }
  function moveSubscription(env, mgName, sub) {
    const g = (env.managementGroups || []).find(x => eqi(x.name, mgName));
    if (!g) return fail(`Management group ${mgName} not found.`);
    if (sub && !eqi(sub, env.subscription.name) && !eqi(sub, env.subscription.id)) return fail(`Subscription ${sub} not found.`);
    env.managementGroups.forEach(x => { x.subscriptions = (x.subscriptions || []).filter(s => !eqi(s, env.subscription.name)); });
    g.subscriptions = [...(g.subscriptions || []), env.subscription.name];
    log(env, 'Move subscription', `${env.subscription.name} → ${g.name}`, true);
    return done({ item: g });
  }
  function subnetArgs(args, name, isNew) {
    const d = { name };
    const p = A(args, 'address-prefixes', 'address-prefix'); if (p) d.prefix = list(p)[0];
    const nsg = A(args, 'network-security-group', 'nsg'); if (nsg !== undefined) d.nsg = nsg === '""' ? '' : String(nsg).split('/').pop();
    const rt = A(args, 'route-table'); if (rt !== undefined) d.routeTable = String(rt).split('/').pop();
    const nat = A(args, 'nat-gateway'); if (nat !== undefined) d.natGateway = String(nat).split('/').pop();
    const se = A(args, 'service-endpoints'); if (se !== undefined) d.serviceEndpoints = list(se);
    const del = A(args, 'delegations'); if (del !== undefined) d.delegation = del;
    const dos = A(args, 'default-outbound-access'); if (dos !== undefined) d.privateSubnet = yesNo(dos) === false;
    if (isNew && !d.prefix) d.prefix = '';
    return d;
  }
  function nsgRuleArgs(args, name, partial) {
    const d = { name };
    const map = { priority: 'priority', direction: 'direction', access: 'access', protocol: 'protocol', 'source-address-prefixes': 'source', 'source-port-ranges': 'sourcePorts', 'destination-address-prefixes': 'destination', 'destination-port-ranges': 'destinationPorts' };
    Object.entries(map).forEach(([f, k]) => { const v = A(args, f); if (v !== undefined) d[k] = Array.isArray(v) ? v.join(',') : v; });
    if (d.protocol) d.protocol = ({ tcp: 'TCP', udp: 'UDP', icmp: 'ICMP', '*': 'Any', any: 'Any' })[lc(d.protocol)] || d.protocol;
    if (d.direction) d.direction = /^in/i.test(d.direction) ? 'Inbound' : 'Outbound';
    if (d.access) d.access = /^allow/i.test(d.access) ? 'Allow' : 'Deny';
    if (!partial) { if (!d.source) d.source = 'Any'; if (!d.destination) d.destination = 'Any'; if (!d.sourcePorts) d.sourcePorts = '*'; if (!d.destinationPorts) d.destinationPorts = '80'; if (!d.protocol) d.protocol = 'Any'; if (!d.access) d.access = 'Allow'; if (!d.direction) d.direction = 'Inbound'; }
    if (d.source === '*') d.source = 'Any'; if (d.destination === '*') d.destination = 'Any';
    return d;
  }
  function mapRuntime(r) {
    const s = lc(r);
    if (s.includes('dotnet') && s.includes('10')) return '.NET 10 (LTS)';
    if (s.includes('dotnet') && s.includes('9')) return '.NET 9 (STS)';
    if (s.includes('dotnet') && s.includes('8')) return '.NET 8 (LTS)';
    if (s.includes('dotnet')) return '.NET 10 (LTS)';
    if (s.includes('node')) return 'Node 22 LTS';
    if (s.includes('python')) return 'Python 3.12';
    if (s.includes('java')) return 'Java 21';
    if (s.includes('php')) return 'PHP 8.3';
    return r;
  }
  function peeringState(env, vnet, p) {
    const remote = findRes(env, 'vnet', p.remoteVnet);
    if (!remote) return 'Disconnected';
    return remote.props.peerings.some(x => eqi(x.remoteVnet, vnet.name)) ? 'Connected' : 'Initiated';
  }
  function table(rows) {
    if (!rows.length) return '[]';
    const cols = Object.keys(rows[0]);
    const w = cols.map(c => Math.min(48, Math.max(c.length, ...rows.map(r => String(r[c] == null ? '' : r[c]).length))));
    const line = r => cols.map((c, i) => String(r[c] == null ? '' : r[c]).slice(0, 48).padEnd(w[i])).join('  ');
    return [cols.map((c, i) => c.padEnd(w[i])).join('  '), w.map(n => '-'.repeat(n)).join('  '), ...rows.map(line)].join('\n');
  }
  // ------------------------------------------------------------------------------------------
  // ---- added for AZ-104 labs 5–7 (additive): rules, hooks, Network Watcher and CLI commands ----
  // ------------------------------------------------------------------------------------------
  const lastSeg = v => { if (v === undefined || v === true || v === null) return undefined; const s = String(Array.isArray(v) ? v[0] : v).trim(); return s ? s.split('/').pop() : ''; };
  // PE_GROUPS / PE_ZONES are declared once, with the AZ-305 lab types (search "Private endpoints: valid target sub-resources").
  const ACR_PULL_ROLES = ['AcrPull', 'AcrPush', 'Contributor', 'Owner'];
  const SAS_PERMS = 'racwdxyltfmei';
  const ISO_UTC = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?Z?)?$/;
  const isPrivateIp = ip => { const n = ipToInt(ip); if (n === null) return false; return [['10.0.0.0/8'], ['172.16.0.0/12'], ['192.168.0.0/16'], ['100.64.0.0/10']].some(([c]) => { const p = parseCidr(c); return n >= p.start && n <= p.end; }); };

  // Managed disks live on VMs in this simulator: data disks by name, OS disks as <vm>_OsDisk.
  function findDisk(env, name, rg) {
    const n = lastSeg(name);
    for (const vm of env.resources.filter(r => r.type === 'vm' && (!rg || eqi(r.resourceGroup, rg)))) {
      const d = vm.props.dataDisks.find(x => eqi(x.name, n));
      if (d) return { vm, disk: d, os: false, sizeGiB: Number(d.sizeGiB), sku: d.sku };
      if (eqi(`${vm.name}_OsDisk`, n)) return { vm, disk: null, os: true, sizeGiB: Number(vm.props.osDiskSizeGiB), sku: vm.props.osDiskType };
    }
    return null;
  }
  // Checks that an image in a private Azure Container Registry can be pulled with the given managed identity.
  function registryPullError(env, image, identity) {
    const m = /^([a-z0-9]+)\.azurecr\.io\/([^:@\s]+)(?::([^@\s]+))?$/i.exec(String(image || '').trim());
    if (!m) return null;
    const reg = env.resources.find(r => r.type === 'containerRegistry' && eqi(r.name, m[1]));
    if (!reg) return `Registry ${m[1]}.azurecr.io was not found.`;
    const tag = m[3] || 'latest';
    const repo = reg.props.repositories.find(x => eqi(x.name, m[2]));
    if (!repo || !(repo.tags || []).some(t => eqi(t, tag))) return `Image ${m[2]}:${tag} was not found in registry ${reg.name}. Import or push it first.`;
    if (!identity) return `The image is in the private registry ${reg.name}. Configure registry authentication with a managed identity that has the AcrPull role on the registry.`;
    if (!effectiveRoles(env, identity, scopeOf(reg)).some(a => ACR_PULL_ROLES.includes(a.role))) return `Managed identity ${identity} is not authorized to pull from ${reg.name}. Assign it the AcrPull role on the registry first.`;
    return null;
  }
  function extTypeRules(env, type, p, existing) {
    switch (type) {
      case 'storageAccount':
        if (p.pointInTimeRestoreDays > 0) {
          if (p.hierarchicalNamespace) return 'Point-in-time restore is not supported for accounts with a hierarchical namespace.';
          if (p.performance === 'Premium') return 'Point-in-time restore supports Standard general-purpose v2 accounts only.';
          if (!p.blobVersioning || !p.changeFeed || !(p.blobSoftDeleteDays > 0)) return 'Point-in-time restore requires blob versioning, blob change feed and blob soft delete to be enabled.';
          if (p.pointInTimeRestoreDays >= p.blobSoftDeleteDays) return `The point-in-time restore retention (${p.pointInTimeRestoreDays} days) must be at least one day less than the blob soft delete retention (${p.blobSoftDeleteDays} days).`;
        }
        if (p.sasExpirationPeriod && !/^\d{1,3}\.\d{2}:\d{2}:\d{2}$/.test(p.sasExpirationPeriod)) return 'SAS expiration period must use the format DD.HH:MM:SS, e.g. 7.00:00:00.';
        break;
      case 'containerInstance': {
        const e = registryPullError(env, p.image, p.registryIdentity);
        if (e) return e;
        if (p.registryIdentity && !eqi(p.identity, p.registryIdentity)) return `The registry identity ${p.registryIdentity} must also be assigned to the container group (Identity: user assigned).`;
        break;
      }
      case 'containerApp': {
        const e = registryPullError(env, p.image, p.registryIdentity);
        if (e) return e;
        if (p.scaleRuleType === 'http' && p.ingress === 'Disabled') return 'An HTTP scale rule requires ingress to be enabled.';
        break;
      }
      case 'webApp': {
        const plan = findRes(env, 'appServicePlan', p.plan);
        if (p.alwaysOn && plan && plan.props.sku === 'F1') return 'Always On is not available in the Free (F1) tier. Scale up to Basic or higher.';
        break;
      }
      case 'privateEndpoint': {
        const tgt = findRes(env, p.targetType, p.target);
        if (!tgt) return `${(T[p.targetType] || {}).label || p.targetType} "${p.target}" was not found.`;
        p.target = tgt.name;
        if (!(PE_GROUPS[p.targetType] || []).includes(p.groupId)) return `Sub-resource "${p.groupId}" is not valid for ${T[p.targetType].label.toLowerCase()}. Valid: ${(PE_GROUPS[p.targetType] || []).join(', ')}.`;
        if (/^(GatewaySubnet|AzureBastionSubnet|AzureFirewallSubnet)$/i.test(p.subnet)) return `Private endpoints can't be placed in ${p.subnet}.`;
        if (p.privateDnsZone && !eqi(p.privateDnsZone, PE_ZONES[p.groupId])) return `For the ${p.groupId} sub-resource the private DNS zone must be ${PE_ZONES[p.groupId]}.`;
        if (existing && (existing.props.target !== p.target || existing.props.groupId !== p.groupId || existing.props.subnet !== p.subnet)) return 'The target resource, sub-resource and subnet of a private endpoint cannot be changed. Create a new private endpoint.';
        break;
      }
      case 'snapshot': {
        const d = findDisk(env, p.sourceDisk);
        if (!d) return `Managed disk "${p.sourceDisk}" was not found.`;
        p.sourceDisk = d.disk ? d.disk.name : `${d.vm.name}_OsDisk`;
        p.sizeGiB = d.sizeGiB;
        if (/UltraSSD|PremiumV2/.test(d.sku) && !p.incremental) return 'Ultra Disks and Premium SSD v2 support incremental snapshots only.';
        if (p.incremental && p.sku === 'Premium_LRS') p.sku = 'Standard_LRS'; // incremental snapshots are always stored on Standard HDD
        break;
      }
      case 'vnetGateway': {
        if (/^VpnGw[1-5]$/i.test(p.sku)) return `${p.sku} (non-AZ SKU) can no longer be created. Use ${p.sku}AZ.`;
        if (p.gatewayType === 'Vpn' && /^Er/.test(p.sku)) return `${p.sku} is an ExpressRoute SKU. Choose a VPN SKU (VpnGw1AZ–VpnGw5AZ or Basic).`;
        if (p.gatewayType === 'ExpressRoute' && !/^Er/.test(p.sku)) return 'Choose an ExpressRoute SKU (ErGw1AZ–ErGw3AZ or ErGwScale).';
        const v = findRes(env, 'vnet', p.vnet);
        if (v) {
          if (!v.props.subnets.some(s => s.name === 'GatewaySubnet')) return `Virtual network ${v.name} must contain a subnet named GatewaySubnet (/27 or larger recommended).`;
          const other = env.resources.find(r => r.type === 'vnetGateway' && r !== existing && eqi(r.props.vnet, v.name) && r.props.gatewayType === p.gatewayType);
          if (other && !existing) return `Virtual network ${v.name} already has a ${p.gatewayType} gateway (${other.name}).`;
        }
        const pip = findRes(env, 'publicIp', p.publicIp);
        if (pip && !existing) {
          const users = env.resources.filter(r => r !== existing && ((r.type === 'vnetGateway' || r.type === 'natGateway' || r.type === 'bastion' || r.type === 'vm') && eqi(r.props.publicIp, pip.name) || (r.type === 'loadBalancer' && eqi(r.props.frontendPublicIp, pip.name))));
          if (users.length) return `Public IP ${pip.name} is already used by ${users[0].name}.`;
          if (/AZ$/.test(p.sku) && pip.props.zones === 'No Zone') return `${p.sku} requires a zone-redundant or zonal Standard public IP address.`;
        }
        if (p.sku === 'Basic' && (p.activeActive || p.bgp)) return 'The Basic SKU supports neither active-active mode nor BGP.';
        if (p.vpnType === 'PolicyBased' && p.sku !== 'Basic' && p.gatewayType === 'Vpn') return 'Policy-based VPN is supported only with the Basic SKU; use RouteBased.';
        break;
      }
      case 'localNetworkGateway':
        if (ipToInt(p.gatewayIp) === null) return 'Enter the public IPv4 address of the on-premises VPN device.';
        if (isPrivateIp(p.gatewayIp)) return `${p.gatewayIp} is a private address; enter the public IP address of the on-premises VPN device.`;
        if (!p.addressPrefixes.length) return 'Enter at least one on-premises address space.';
        break;
      case 'vpnConnection': {
        const gw = findRes(env, 'vnetGateway', p.vnetGateway);
        if (p.connectionType === 'IPsec') {
          if (!p.localGateway) return 'A site-to-site connection needs a local network gateway.';
          if (gw && gw.props.gatewayType !== 'Vpn') return `${gw.name} is not a VPN gateway.`;
          if (!String(p.sharedKey || '').trim()) return 'Enter the shared key (PSK) that is also configured on the on-premises VPN device.';
          if (String(p.sharedKey).length > 128) return 'The shared key can be at most 128 characters.';
          const lgw = findRes(env, 'localNetworkGateway', p.localGateway);
          const v = gw && findRes(env, 'vnet', gw.props.vnet);
          if (lgw && v && lgw.props.addressPrefixes.some(a => v.props.addressSpace.some(b => cidrOverlap(parseCidr(a), parseCidr(b))))) return `The on-premises address space of ${lgw.name} overlaps with ${v.name}.`;
        }
        break;
      }
      case 'flowLog': {
        if (p.targetType === 'Network security group') return 'New NSG flow logs can no longer be created (blocked since 30 June 2025; NSG flow logs retire on 30 September 2027). Create a virtual network flow log.';
        const v = findRes(env, 'vnet', p.target);
        const st = findRes(env, 'storageAccount', p.storageAccount);
        if (v && st && st.location !== v.location) return `Storage account ${st.name} is in ${st.location}; it must be in the same region as ${v.name} (${v.location}).`;
        if (st && st.props.performance === 'Premium') return 'Flow logs need a Standard general-purpose v2 storage account.';
        if (p.trafficAnalytics && !p.workspace) return 'Traffic analytics needs a Log Analytics workspace.';
        if (v && env.resources.some(r => r.type === 'flowLog' && !(existing && r.name === existing.name && r.resourceGroup === existing.resourceGroup) && eqi(r.props.target, v.name) && (!existing || !eqi(r.props.target, existing.props.target) || r.props !== existing.props))) {
          if (!existing) return `Virtual network ${v.name} already has a flow log.`;
        }
        break;
      }
      default:
    }
    return null;
  }
  function extRegionRules(env, res) {
    const p = res.props;
    const same = (refType, refName, label) => { const r = findRes(env, refType, refName); return r && r.location !== 'global' && r.location !== res.location ? `${label} ${r.name} is in ${r.location}; it must be in the same region as the ${T[res.type].label.toLowerCase()} (${res.location}).` : null; };
    if (res.type === 'privateEndpoint') return same('vnet', p.vnet, 'Virtual network');
    if (res.type === 'vnetGateway') return same('vnet', p.vnet, 'Virtual network') || same('publicIp', p.publicIp, 'Public IP address');
    if (res.type === 'vpnConnection') return same('vnetGateway', p.vnetGateway, 'Virtual network gateway') || (p.localGateway && same('localNetworkGateway', p.localGateway, 'Local network gateway'));
    if (res.type === 'flowLog') return same('vnet', p.target, 'Virtual network');
    if (res.type === 'snapshot') { const d = findDisk(env, p.sourceDisk); if (d && d.vm.location !== res.location) return `The source disk is in ${d.vm.location}; create the snapshot in the same region.`; }
    return null;
  }
  function extChildRules(env, res, ck, c, existing) {
    if (res.type === 'storageAccount' && ck === 'containers') {
      if (existing && existing.immutabilityState === 'Locked') {
        if (c.immutabilityState !== 'Locked' || Number(c.immutabilityDays) < Number(existing.immutabilityDays)) return 'A locked immutability policy can only be extended; it cannot be removed, unlocked or shortened.';
        if (c.allowProtectedAppendWrites !== existing.allowProtectedAppendWrites) return 'Protected append writes can only be changed on an unlocked policy.';
      }
      if (Number(c.immutabilityDays) > 0 && c.immutabilityState === 'None') c.immutabilityState = 'Unlocked';
      if (c.immutabilityState !== 'None' && !(Number(c.immutabilityDays) > 0)) return 'Enter the retention period of the time-based retention policy (1–146000 days).';
      if (Number(c.immutabilityDays) === 0) c.allowProtectedAppendWrites = false;
      if (!c.defaultEncryptionScope) c.defaultEncryptionScope = '$account-encryption-key';
      if (existing && existing.defaultEncryptionScope !== c.defaultEncryptionScope) return 'The default encryption scope of a container can only be set when the container is created.';
      if (existing && !!existing.denyEncryptionScopeOverride !== !!c.denyEncryptionScopeOverride) return 'The encryption scope override setting can only be set when the container is created.';
      if (c.defaultEncryptionScope !== '$account-encryption-key') {
        const sc = res.props.encryptionScopes.find(x => eqi(x.name, c.defaultEncryptionScope));
        if (!sc) return `Encryption scope ${c.defaultEncryptionScope} does not exist in ${res.name}.`;
        c.defaultEncryptionScope = sc.name;
      }
    }
    if (res.type === 'storageAccount' && ck === 'accessPolicies') {
      const cont = res.props.containers.find(x => eqi(x.name, c.container));
      if (!cont) return `Container ${c.container} does not exist in ${res.name}.`;
      c.container = cont.name;
      if (!res.props.allowSharedKeyAccess) return 'Stored access policies are used by service SAS tokens that are signed with the account key. Enable storage account key access first.';
      const perms = String(c.permissions || '').replace(/\s/g, '');
      if (!perms || [...perms].some(ch => !SAS_PERMS.includes(ch))) return `Permissions must be letters from ${SAS_PERMS} (e.g. rl = read and list).`;
      c.permissions = [...SAS_PERMS].filter(ch => perms.includes(ch)).join('');
      if (!ISO_UTC.test(c.expiry || '')) return 'Enter the expiry time in UTC, e.g. 2027-03-31T23:59:59Z.';
      if (c.start && !ISO_UTC.test(c.start)) return 'Enter the start time in UTC, e.g. 2026-12-07T00:00:00Z.';
      if (c.start && Date.parse(c.start) >= Date.parse(c.expiry)) return 'The start time must be before the expiry time.';
      if (res.props.accessPolicies.filter(x => x !== existing && eqi(x.container, cont.name)).length >= 5) return 'A container can have at most five stored access policies.';
    }
    if (res.type === 'storageAccount' && ck === 'encryptionScopes' && c.keySource === 'Microsoft.KeyVault' && !/^https:\/\/[^/]+\.vault\.azure\.net\/keys\//i.test(c.keyUri || '')) return 'Customer-managed keys need a key URI such as https://<vault>.vault.azure.net/keys/<key>.';
    if (res.type === 'storageAccount' && ck === 'fileShares' && existing && Number(c.quotaGiB) > 5120 && Number(existing.quotaGiB) <= 5120 && res.props.performance === 'Standard') { /* large file shares are enabled by default on new accounts */ }
    if (res.type === 'loadBalancer' && ck === 'backendPools') {
      const vms = list(c.vms);
      const objs = [];
      for (const n of vms) { const vm = findRes(env, 'vm', n); if (!vm) return `Virtual machine ${n} not found.`; objs.push(vm); }
      c.vms = objs.map(v => v.name);
      if (new Set(objs.map(v => lc(v.props.vnet))).size > 1) return 'All virtual machines in a NIC-based backend pool must be in the same virtual network.';
    }
    if (res.type === 'loadBalancer' && ck === 'probes' && /HTTP/.test(c.protocol) && !String(c.path || '').startsWith('/')) return 'HTTP and HTTPS probes need a path that starts with /.';
    if (res.type === 'loadBalancer' && ck === 'rules' && !c.disableOutboundSnat && res.props.outboundRules.some(o => eqi(o.backendPool, c.backendPool))) return `Backend pool ${c.backendPool} is used by an outbound rule. Load-balancing rules that use the same pool must disable outbound SNAT (use outbound rules).`;
    if (res.type === 'loadBalancer' && ck === 'outboundRules') {
      if (res.props.sku !== 'Standard') return 'Outbound rules require a Standard load balancer.';
      if (res.props.type !== 'Public') return 'Outbound rules require a public frontend IP configuration.';
      const pool = res.props.backendPools.find(b => eqi(b.name, c.backendPool));
      if (!pool) return `Backend pool ${c.backendPool} does not exist on ${res.name}.`;
      c.backendPool = pool.name;
      const lbr = res.props.rules.find(r => eqi(r.backendPool, pool.name) && !r.disableOutboundSnat);
      if (lbr) return `Load-balancing rule ${lbr.name} uses backend pool ${pool.name} with default outbound SNAT. Disable outbound SNAT on that rule first.`;
      if (Number(c.allocatedPorts) > 0) {
        if (Number(c.allocatedPorts) % 8) return 'Ports per instance must be a multiple of 8.';
        const n = Math.max(1, (pool.vms || []).length);
        if (Number(c.allocatedPorts) * n > 64000) return `${c.allocatedPorts} ports × ${n} instances exceeds the 64,000 SNAT ports of one frontend IP address.`;
      }
    }
    if (res.type === 'vm' && ck === 'dataDisks' && existing && Number(c.sizeGiB) < Number(existing.sizeGiB)) return `Managed disks can't be shrunk (current size ${existing.sizeGiB} GiB).`;
    if (res.type === 'vnet' && ck === 'peerings') {
      const remote = findRes(env, 'vnet', c.remoteVnet);
      const gwOf = v => env.resources.find(r => r.type === 'vnetGateway' && v && eqi(r.props.vnet, v.name));
      if (c.useRemoteGateways) {
        if (!gwOf(remote)) return `${remote ? remote.name : c.remoteVnet} has no virtual network gateway, so "Use the remote network's gateway" can't be enabled.`;
        if (gwOf(res)) return `${res.name} has its own gateway; it can't also use the remote gateway.`;
      }
      if (c.allowGatewayTransit) { const g = gwOf(res); if (g && g.props.sku === 'Basic') return 'Gateway transit is not supported with the Basic VPN gateway SKU.'; }
    }
    if (res.type === 'dnsZone' && ck === 'records') {
      if (c.type === 'CNAME' && (c.name === '@' || c.name === '')) return 'A CNAME record can\'t be created at the zone apex (@). Use an alias A record instead.';
      if (c.aliasTarget) {
        if (!['A', 'AAAA', 'CNAME'].includes(c.type)) return 'Alias record sets support A, AAAA and CNAME records.';
        const t = env.resources.find(r => ['publicIp', 'frontDoor', 'trafficManager'].includes(r.type) && eqi(r.name, lastSeg(c.aliasTarget)));
        if (!t) return `Alias target ${c.aliasTarget} was not found.`;
        c.aliasTarget = t.name; c.value = '';
      } else if (!String(c.value || '').trim()) return 'Value is required.';
      else if (c.type === 'A' && ipToInt(c.value) === null) return `"${c.value}" is not a valid IPv4 address.`;
    }
    return null;
  }
  // Called after a resource is created or updated (portal and CLI).
  const AFTER_CHANGE = {
    privateEndpoint(env, pe) {
      if (!pe.props.privateIp) pe.props.privateIp = nextIp(env, pe.props.vnet, pe.props.subnet);
      pe.props.connectionState = 'Approved';
      env.resources.filter(z => z.type === 'privateDnsZone').forEach(z => { z.props.records = z.props.records.filter(r => !(r.type === 'A' && eqi(r.name, pe.props.target) && r.privateEndpoint === pe.name && !eqi(z.name, pe.props.privateDnsZone))); });
      if (pe.props.privateDnsZone) {
        const z = findRes(env, 'privateDnsZone', pe.props.privateDnsZone);
        if (z) { z.props.records = z.props.records.filter(r => !(r.type === 'A' && eqi(r.name, pe.props.target))); z.props.records.push({ name: pe.props.target, type: 'A', ttl: 10, value: pe.props.privateIp, privateEndpoint: pe.name }); }
      }
    },
  };
  // Actions on child items that are not plain edits (e.g. file share snapshots).
  function childAction(env, type, name, rg, ck, key, action) {
    const res = findRes(env, type, name, rg);
    if (!res) return fail(`${T[type] ? T[type].label : type} ${name} not found.`);
    const cdef = (T[type].children || {})[ck];
    const item = cdef && res.props[ck].find(c => eqi(c[cdef.key], key));
    if (!item) return fail(`${cdef ? cdef.singular : ck} ${key} not found.`);
    const blocked = lockBlocks(env, scopeOf(res), 'update');
    if (blocked) return fail(blocked);
    if (type === 'storageAccount' && ck === 'fileShares' && action === 'snapshot') {
      item.snapshots = item.snapshots || [];
      if (item.snapshots.length >= 200) return fail('A file share can have at most 200 snapshots.');
      const ts = new Date(Date.UTC(2026, 11, 7, 9, 0, item.snapshots.length)).toISOString().replace('.000Z', '.0000000Z');
      item.snapshots.push(ts);
      log(env, 'Create file share snapshot', `${res.name}/${item.name}`, true, ts);
      return done({ item: { name: item.name, snapshot: ts } });
    }
    return fail(`Unknown action ${action}.`);
  }

  // ---- Network Watcher: IP flow verify (NSG evaluation incl. default rules) ----
  const DEFAULT_NSG_RULES = {
    Inbound: [{ name: 'AllowVnetInBound', priority: 65000, access: 'Allow', protocol: 'Any', source: 'VirtualNetwork', sourcePorts: '*', destination: 'VirtualNetwork', destinationPorts: '*' }, { name: 'AllowAzureLoadBalancerInBound', priority: 65001, access: 'Allow', protocol: 'Any', source: 'AzureLoadBalancer', sourcePorts: '*', destination: 'Any', destinationPorts: '*' }, { name: 'DenyAllInBound', priority: 65500, access: 'Deny', protocol: 'Any', source: 'Any', sourcePorts: '*', destination: 'Any', destinationPorts: '*' }],
    Outbound: [{ name: 'AllowVnetOutBound', priority: 65000, access: 'Allow', protocol: 'Any', source: 'VirtualNetwork', sourcePorts: '*', destination: 'VirtualNetwork', destinationPorts: '*' }, { name: 'AllowInternetOutBound', priority: 65001, access: 'Allow', protocol: 'Any', source: 'Any', sourcePorts: '*', destination: 'Internet', destinationPorts: '*' }, { name: 'DenyAllOutBound', priority: 65500, access: 'Deny', protocol: 'Any', source: 'Any', sourcePorts: '*', destination: 'Any', destinationPorts: '*' }],
  };
  function vnetSpace(env, v) {
    const out = [...v.props.addressSpace];
    const gws = [];
    const gwOf = x => env.resources.filter(r => r.type === 'vnetGateway' && eqi(r.props.vnet, x.name));
    gws.push(...gwOf(v));
    v.props.peerings.forEach(pe => {
      const r = findRes(env, 'vnet', pe.remoteVnet);
      if (!r || !r.props.peerings.some(b => eqi(b.remoteVnet, v.name))) return;
      out.push(...r.props.addressSpace);
      const back = r.props.peerings.find(b => eqi(b.remoteVnet, v.name));
      if (pe.useRemoteGateways && back && back.allowGatewayTransit) gws.push(...gwOf(r));
      if (back && back.useRemoteGateways && pe.allowGatewayTransit) out.push(...[]);
    });
    gws.forEach(g => env.resources.filter(c => c.type === 'vpnConnection' && eqi(c.props.vnetGateway, g.name) && c.props.localGateway).forEach(c => { const l = findRes(env, 'localNetworkGateway', c.props.localGateway); if (l) out.push(...l.props.addressPrefixes); }));
    return out;
  }
  function ipFlowVerify(env, q) {
    const vm = findRes(env, 'vm', lastSeg(q.vm), q.rg || q.resourceGroup || null) || findRes(env, 'vm', lastSeg(q.vm));
    if (!vm) return fail(`Virtual machine ${q.vm} not found.`);
    const dir = /^out/i.test(q.direction || '') ? 'Outbound' : 'Inbound';
    const proto = ({ tcp: 'TCP', udp: 'UDP', icmp: 'ICMP' })[lc(q.protocol || 'TCP')];
    if (!proto) return fail('Protocol must be TCP, UDP or ICMP.');
    const split = (s, defIp) => { const t = String(s == null ? '' : s).trim(); const i = t.lastIndexOf(':'); return i >= 0 ? { ip: t.slice(0, i) || defIp, port: t.slice(i + 1) } : (ipToInt(t) !== null ? { ip: t, port: '*' } : { ip: defIp, port: t || '*' }); };
    const local = split(q.local, vm.props.privateIp);
    const remote = split(q.remote, '');
    if (ipToInt(local.ip) === null || ipToInt(remote.ip) === null) return fail('Use --local <ip>:<port> and --remote <ip>:<port> (IPv4).');
    const v = findRes(env, 'vnet', vm.props.vnet);
    const sn = v && v.props.subnets.find(s => eqi(s.name, vm.props.subnet));
    const space = v ? vnetSpace(env, v).map(parseCidr).filter(Boolean) : [];
    const inSpace = ip => { const n = ipToInt(ip); return space.some(c => n >= c.start && n <= c.end); };
    const addrMatch = (spec, ip) => {
      const s = String(spec || 'Any');
      if (s === '*' || eqi(s, 'Any')) return true;
      if (eqi(s, 'VirtualNetwork')) return inSpace(ip);
      if (eqi(s, 'AzureLoadBalancer')) return ip === '168.63.129.16';
      if (eqi(s, 'Internet')) return !inSpace(ip) && !isPrivateIp(ip) && ip !== '168.63.129.16';
      if (SERVICE_TAGS.some(t => eqi(t, s))) return false;
      const n = ipToInt(ip);
      return list(s).some(x => { const c = parseCidr(x.includes('/') ? x : `${x}/32`); return c && n >= c.start && n <= c.end; });
    };
    const portMatch = (spec, port) => {
      const s = String(spec || '*');
      if (s === '*' || port === '*') return true;
      const n = Number(port);
      return s.split(',').some(x => { const m = /^(\d+)(?:-(\d+))?$/.exec(x.trim()); return m && n >= Number(m[1]) && n <= Number(m[2] || m[1]); });
    };
    const [src, dst] = dir === 'Inbound' ? [remote, local] : [local, remote];
    const nsgNames = [sn && sn.nsg ? { n: sn.nsg, at: 'subnet' } : null, vm.props.nicNsg !== 'None' && vm.props.nicNsgRef ? { n: vm.props.nicNsgRef, at: 'nic' } : null].filter(Boolean);
    if (dir === 'Outbound') nsgNames.reverse();
    let last = { ok: true, access: 'Allow', ruleName: 'No network security group is associated', nsg: '' };
    for (const { n } of nsgNames) {
      const nsg = findRes(env, 'nsg', n);
      if (!nsg) continue;
      const rules = nsg.props.rules.filter(r => r.direction === dir).sort((a, b) => a.priority - b.priority).map(r => ({ ...r, kind: 'securityRules' })).concat(DEFAULT_NSG_RULES[dir].map(r => ({ ...r, kind: 'defaultSecurityRules' })));
      const hit = rules.find(r => (r.protocol === 'Any' || r.protocol === proto) && addrMatch(r.source, src.ip) && addrMatch(r.destination, dst.ip) && portMatch(r.sourcePorts, src.port) && portMatch(r.destinationPorts, dst.port));
      last = { ok: true, access: hit.access, ruleName: `${hit.kind}/${hit.name}`, nsg: nsg.name };
      if (hit.access === 'Deny') return last;
    }
    return last;
  }

  // ---- Azure CLI: generic --query/-o tsv and $(...) command substitution ----
  function substituteCommands(env, line) {
    let err = null;
    const out = line.replace(/\$\(([^()]*)\)/g, (m, inner) => {
      if (err) return '';
      const r = cli(env, inner);
      if (r.err) { err = r.err; return ''; }
      return String(r.out || '').trim();
    });
    return err ? { err } : { line: out };
  }
  function applyQuery(r, args) {
    if (!r || r.err || r.out === undefined) return r;
    const q = A(args, 'query');
    const tsv = /^tsv$/i.test(String(A(args, 'output', 'o') || ''));
    if (q === undefined || q === true) return r;
    let o; try { o = JSON.parse(r.out); } catch (e) { return r; }
    const path = String(q).replace(/^\[0\]\.?/, '').trim();
    const get = (obj, pth) => pth.split('.').reduce((v, k) => (v === undefined || v === null ? undefined : v[k]), obj);
    let v = Array.isArray(o) && /^\[0\]/.test(String(q)) ? get(o[0], path) : get(o, path);
    if (v === undefined && o && o.properties) v = get(o.properties, path);
    if (v === undefined) return { out: tsv ? '' : 'null' };
    return { out: tsv && typeof v !== 'object' ? String(v) : json(v) };
  }
  const fakeGuid = s => { let h = 0; const x = String(s); for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0; const hex = (h.toString(16) + '0000000000000000').repeat(3); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; };
  const accountRes = (env, args, rg) => { const acc = A(args, 'account-name', 'storage-account'); return env.resources.find(r => r.type === 'storageAccount' && eqi(r.name, lastSeg(acc)) && (!rg || eqi(r.resourceGroup, rg))) || env.resources.find(r => r.type === 'storageAccount' && eqi(r.name, lastSeg(acc))); };
  const noAcc = args => ({ err: `(ResourceNotFound) Storage account ${A(args, 'account-name', 'storage-account')} was not found.` });
  Object.assign(STORAGE_FLAGS, { 'sas-expiration-period|sas-exp': 'sasExpirationPeriod', 'key-expiration-period-in-days|key-exp-days': 'keyExpirationDays' });

  // Lifecycle management policy JSON ({"rules":[...]}) → lifecycleRules children (the whole policy is replaced).
  function parseManagementPolicy(raw) {
    let o;
    try { o = JSON.parse(Array.isArray(raw) ? raw.join(' ') : String(raw)); } catch (e) { return { error: 'ERROR: --policy must be the policy JSON, e.g. \'{"rules":[{"enabled":true,"name":"r1","type":"Lifecycle","definition":{...}}]}\'.' }; }
    const rules = (o.policy || o).rules;
    if (!Array.isArray(rules) || !rules.length) return { error: '(InvalidPolicy) The policy must contain at least one rule.' };
    const days = a => (a ? (a.daysAfterModificationGreaterThan !== undefined ? a.daysAfterModificationGreaterThan : a.daysAfterCreationGreaterThan !== undefined ? a.daysAfterCreationGreaterThan : a.daysAfterLastAccessTimeGreaterThan) : 0) || 0;
    const out = [];
    for (const r of rules) {
      const d = r.definition || {};
      const b = (d.actions || {}).baseBlob || {};
      const ver = (d.actions || {}).version || {};
      const f = d.filters || {};
      if (!r.name) return { error: '(InvalidPolicy) Every rule needs a name.' };
      if (!(f.blobTypes || []).length) return { error: `(InvalidPolicy) Rule ${r.name}: filters.blobTypes is required (e.g. ["blockBlob"]).` };
      out.push({ name: r.name, prefix: (f.prefixMatch || [])[0] || '', coolAfterDays: days(b.tierToCool), coldAfterDays: days(b.tierToCold), archiveAfterDays: days(b.tierToArchive), deleteAfterDays: days(b.delete), deleteVersionsAfterDays: days(ver.delete), enabled: r.enabled !== false });
    }
    return { rules: out };
  }
  function rememberAutoscale(env, name, r) { env.autoscaleSettings = env.autoscaleSettings || {}; env.autoscaleSettings[lc(name)] = { name, type: r.type, target: r.name, resourceGroup: r.resourceGroup, rules: [] }; }
  const baseAutoscaleCreate = CLI['monitor autoscale create'];
  const baseLbCreate = CLI['network lb create'];
  const baseBlobProps = CLI['storage account blob-service-properties update'];
  Object.assign(CLI, {
    // storage: data protection, lifecycle, immutability, SAS policies, encryption scopes, Azure Files
    'storage account blob-service-properties update': ctx => {
      const { env, args, rg, res } = ctx;
      const r = baseBlobProps(ctx);
      if (r.err) return r;
      const p = {};
      if (args['enable-change-feed'] !== undefined) p.changeFeed = yesNo(args['enable-change-feed']) !== false;
      if (args['enable-restore-policy'] !== undefined) p.pointInTimeRestoreDays = yesNo(args['enable-restore-policy']) === false ? 0 : Number(A(args, 'restore-days') || 0);
      if (p.pointInTimeRestoreDays === 0 && args['enable-restore-policy'] !== undefined && yesNo(args['enable-restore-policy']) !== false) return { err: 'ERROR: --restore-days is required when --enable-restore-policy is true.' };
      if (!Object.keys(p).length) return r;
      return res(updateResource(env, 'storageAccount', A(args, 'account-name', 'n'), rg, { props: p }));
    },
    'storage account management-policy create': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      const pol = parseManagementPolicy(A(args, 'policy'));
      if (pol.error) return { err: pol.error };
      const before = clone(acc.props.lifecycleRules);
      acc.props.lifecycleRules = [];
      for (const rule of pol.rules) {
        const r = addChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'lifecycleRules', rule);
        if (!r.ok) { acc.props.lifecycleRules = before; return res(r); }
      }
      return { out: json({ policy: { rules: acc.props.lifecycleRules } }) };
    },
    'storage account management-policy show': ({ env, args, rg }) => { const acc = accountRes(env, args, rg); return acc ? { out: json({ policy: { rules: acc.props.lifecycleRules } }) } : noAcc(args); },
    'storage account file-service-properties update': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg) || findRes(env, 'storageAccount', A(args, 'name', 'n')); if (!acc) return noAcc(args);
      const p = {};
      if (args['enable-delete-retention'] !== undefined) {
        if (yesNo(args['enable-delete-retention']) === false) p.shareSoftDeleteDays = 0;
        else { const d = A(args, 'delete-retention-days'); if (d === undefined) return { err: 'ERROR: --delete-retention-days is required when --enable-delete-retention is true.' }; p.shareSoftDeleteDays = d; }
      }
      return res(updateResource(env, 'storageAccount', acc.name, acc.resourceGroup, { props: p }));
    },
    'storage account encryption-scope create': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      return res(addChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'encryptionScopes', { name: A(args, 'name', 'n'), keySource: A(args, 'key-source', 's') || 'Microsoft.Storage', keyUri: A(args, 'key-uri', 'u') || '', infrastructureEncryption: args['require-infrastructure-encryption'] !== undefined && yesNo(args['require-infrastructure-encryption']) !== false }));
    },
    'storage account encryption-scope list': ({ env, args, rg }) => { const acc = accountRes(env, args, rg); return acc ? { out: table(acc.props.encryptionScopes.map(s => ({ Name: s.name, Source: s.keySource, State: 'Enabled' }))) } : noAcc(args); },
    'storage container immutability-policy create': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      const p = { immutabilityDays: A(args, 'period'), immutabilityState: 'Unlocked' };
      const cont = acc.props.containers.find(c => eqi(c.name, A(args, 'container-name', 'c')));
      if (cont && cont.immutabilityState === 'Locked') p.immutabilityState = 'Locked';
      if (A(args, 'allow-protected-append-writes', 'w') !== undefined) p.allowProtectedAppendWrites = yesNo(A(args, 'allow-protected-append-writes', 'w')) !== false;
      return res(updateChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'containers', A(args, 'container-name', 'c'), p));
    },
    'storage container immutability-policy lock': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      if (!A(args, 'if-match')) return { err: 'ERROR: the following arguments are required: --if-match' };
      const cont = acc.props.containers.find(c => eqi(c.name, A(args, 'container-name', 'c')));
      if (!cont || !(cont.immutabilityDays > 0)) return { err: '(ContainerImmutabilityPolicyNotFound) The container has no time-based retention policy.' };
      return res(updateChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'containers', cont.name, { immutabilityState: 'Locked' }));
    },
    'storage container immutability-policy show': ({ env, args, rg }) => { const acc = accountRes(env, args, rg); if (!acc) return noAcc(args); const c = acc.props.containers.find(x => eqi(x.name, A(args, 'container-name', 'c'))); return c ? { out: json({ immutabilityPeriodSinceCreationInDays: c.immutabilityDays, state: c.immutabilityState, allowProtectedAppendWrites: c.allowProtectedAppendWrites, etag: `"0x8DD${fakeGuid(c.name).slice(0, 12).toUpperCase()}"` }) } : { err: 'Container not found.' }; },
    'storage container policy create': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      return res(addChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'accessPolicies', { name: A(args, 'name', 'n'), container: A(args, 'container-name', 'c'), permissions: A(args, 'permissions') || '', start: A(args, 'start') || '', expiry: A(args, 'expiry') || '' }));
    },
    'storage container policy list': ({ env, args, rg }) => { const acc = accountRes(env, args, rg); if (!acc) return noAcc(args); const c = A(args, 'container-name', 'c'); return { out: json(Object.fromEntries(acc.props.accessPolicies.filter(p => eqi(p.container, c)).map(p => [p.name, { permission: p.permissions, start: p.start || null, expiry: p.expiry }]))) }; },
    'storage share-rm update': ({ env, args, rg, res }) => {
      const acc = accountRes(env, args, rg); if (!acc) return noAcc(args);
      const p = {}; if (A(args, 'quota', 'q') !== undefined) p.quotaGiB = A(args, 'quota', 'q'); if (A(args, 'access-tier')) p.tier = A(args, 'access-tier');
      return res(updateChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'fileShares', A(args, 'name', 'share-name', 'n'), p));
    },
    'storage share-rm snapshot': ({ env, args, rg, res }) => { const acc = accountRes(env, args, rg); if (!acc) return noAcc(args); return res(childAction(env, 'storageAccount', acc.name, acc.resourceGroup, 'fileShares', A(args, 'name', 'n'), 'snapshot')); },
    'storage share-rm list': ({ env, args, rg }) => { const acc = accountRes(env, args, rg); return acc ? { out: table(acc.props.fileShares.map(s => ({ Name: s.name, QuotaGiB: s.quotaGiB, AccessTier: s.tier, Snapshots: (s.snapshots || []).length }))) } : noAcc(args); },
    // networking: private endpoints
    'network private-endpoint create': ({ env, args, name, rg, loc, tags, res }) => {
      const id = String(A(args, 'private-connection-resource-id') || '');
      const sc = normalizeScope(env, id);
      const m = /^res:([^:]+):([^:]*):(.+)$/.exec(sc);
      if (!m || !T[m[1]]) return { err: '(InvalidResourceId) --private-connection-resource-id must be the resource ID of the target resource.' };
      const g = A(args, 'group-id', 'group-ids');
      return res(createResource(env, 'privateEndpoint', { name, resourceGroup: rg, location: loc, tags, props: { targetType: m[1], target: m[3], groupId: g === undefined ? undefined : String(Array.isArray(g) ? g[0] : g), vnet: lastSeg(A(args, 'vnet-name')), subnet: lastSeg(A(args, 'subnet')) } }));
    },
    'network private-endpoint dns-zone-group create': ({ env, args, rg, res }) => res(updateResource(env, 'privateEndpoint', A(args, 'endpoint-name'), rg, { props: { privateDnsZone: lastSeg(A(args, 'private-dns-zone')) } })),
    'network private-endpoint show': ({ env, needRes }) => { const r = needRes('privateEndpoint'); return r ? { out: showRes(env, r) } : { err: 'Private endpoint not found.' }; },
    'network private-dns record-set list': ({ env, args, rg }) => { const z = findRes(env, 'privateDnsZone', A(args, 'zone-name', 'z'), rg); return z ? { out: table(z.props.records.map(r => ({ Name: r.name, Type: r.type, TTL: r.ttl, Value: r.value }))) } : { err: 'Zone not found.' }; },
    'storage account show-connection-string': () => ({ err: 'This lab does not use connection strings. Use Microsoft Entra authorization or SAS.' }),
    // containers and compute
    'acr show': ({ env, needRes }) => { const r = needRes('containerRegistry'); return r ? { out: showRes(env, r) } : { err: 'Registry not found.' }; },
    'acr import': ({ env, args, name, rg, res }) => {
      const reg = findRes(env, 'containerRegistry', name, rg) || findRes(env, 'containerRegistry', name);
      if (!reg) return { err: `(ResourceNotFound) Registry ${name} not found.` };
      const src = String(A(args, 'source') || '');
      if (!/^[a-z0-9.-]+\.[a-z]{2,}\/[^\s]+$/i.test(src)) return { err: 'ERROR: --source must be a fully qualified image, e.g. mcr.microsoft.com/azuredocs/aci-helloworld:latest' };
      const srcRepo = src.split('/').slice(1).join('/').split(/[:@]/)[0];
      const img = String(A(args, 'image', 't') || `${srcRepo}:${(/:([^:@/]+)$/.exec(src) || [, 'latest'])[1]}`);
      const [repo, tag] = img.includes(':') ? [img.slice(0, img.lastIndexOf(':')), img.slice(img.lastIndexOf(':') + 1)] : [img, 'latest'];
      const ex = reg.props.repositories.find(x => eqi(x.name, repo));
      if (ex) return res(updateChild(env, 'containerRegistry', reg.name, reg.resourceGroup, 'repositories', ex.name, { tags: [...new Set([...(ex.tags || []), tag])], source: src }));
      return res(addChild(env, 'containerRegistry', reg.name, reg.resourceGroup, 'repositories', { name: repo, tags: [tag], source: src }));
    },
    'acr repository list': ({ env, args }) => { const reg = findRes(env, 'containerRegistry', A(args, 'name', 'n')); return reg ? { out: json(reg.props.repositories.map(r => r.name)) } : { err: 'Registry not found.' }; },
    'acr repository show-tags': ({ env, args }) => { const reg = findRes(env, 'containerRegistry', A(args, 'name', 'n')); const r = reg && reg.props.repositories.find(x => eqi(x.name, A(args, 'repository'))); return r ? { out: json(r.tags) } : { err: 'Repository not found.' }; },
    'identity show': ({ env, needRes }) => { const r = needRes('userAssignedIdentity'); return r ? { out: json({ id: armId(env, r), name: r.name, location: r.location, resourceGroup: r.resourceGroup, principalId: fakeGuid(`p-${r.name}`), clientId: fakeGuid(`c-${r.name}`), type: T.userAssignedIdentity.provider }) } : { err: 'Identity not found.' }; },
    'containerapp env create': ({ env, args, name, rg, loc, tags, res }) => {
      const ld = lc(A(args, 'logs-destination') || 'log-analytics');
      if (!['none', 'log-analytics', 'azure-monitor'].includes(ld)) return { err: 'ERROR: --logs-destination must be none, log-analytics or azure-monitor.' };
      const ws = lastSeg(A(args, 'logs-workspace-id'));
      const law = ws ? env.resources.find(r => r.type === 'logAnalytics' && (eqi(r.name, ws))) : null;
      return res(createResource(env, 'containerAppEnv', { name, resourceGroup: rg, location: loc, tags, props: { logAnalytics: law ? law.name : '', zoneRedundant: args['zone-redundant'] !== undefined && yesNo(args['zone-redundant']) !== false, plan: yesNo(A(args, 'enable-workload-profiles')) === false ? 'Consumption only' : 'Workload profiles' } }));
    },
    'containerapp create': ({ env, args, name, rg, tags, res }) => {
      const envName = lastSeg(A(args, 'environment'));
      const image = A(args, 'image');
      const server = A(args, 'registry-server');
      if (image && /\.azurecr\.io\//i.test(image) && (!server || !String(image).toLowerCase().startsWith(String(server).toLowerCase()))) return { err: 'ERROR: images from Azure Container Registry need --registry-server <registry>.azurecr.io and --registry-identity (or registry credentials).' };
      const ri = A(args, 'registry-identity');
      const ing = A(args, 'ingress');
      const st = A(args, 'scale-rule-type');
      return res(createResource(env, 'containerApp', { name, resourceGroup: rg, tags, props: {
        environment: envName, image: image || 'mcr.microsoft.com/k8se/quickstart:latest', cpu: A(args, 'cpu') !== undefined ? String(Number(A(args, 'cpu'))) : undefined,
        ingress: ing === undefined ? 'Disabled' : lc(ing) === 'external' ? 'Accepting traffic from anywhere' : lc(ing) === 'internal' ? 'Limited to Container Apps environment' : ing,
        targetPort: A(args, 'target-port'), minReplicas: A(args, 'min-replicas'), maxReplicas: A(args, 'max-replicas'),
        registryIdentity: ri && !eqi(ri, 'system') ? lastSeg(ri) : '', revisionMode: A(args, 'revisions-mode') ? (lc(A(args, 'revisions-mode')) === 'multiple' ? 'Multiple' : 'Single') : undefined,
        scaleRuleType: st ? lc(st) : undefined, scaleRuleHttpConcurrency: A(args, 'scale-rule-http-concurrency'),
      } }));
    },
    'snapshot create': ({ env, args, name, rg, loc, tags, res }) => {
      const d = findDisk(env, A(args, 'source'));
      return res(createResource(env, 'snapshot', { name, resourceGroup: rg, location: loc || (d ? d.vm.location : undefined), tags, props: { sourceDisk: lastSeg(A(args, 'source')), incremental: yesNo(A(args, 'incremental')) === true, sku: A(args, 'sku') || 'Standard_LRS' } }));
    },
    'disk show': ({ env, name, rg }) => { const d = findDisk(env, name, rg); return d ? { out: json({ id: `/subscriptions/${env.subscription.id}/resourceGroups/${d.vm.resourceGroup}/providers/Microsoft.Compute/disks/${d.disk ? d.disk.name : `${d.vm.name}_OsDisk`}`, name: d.disk ? d.disk.name : `${d.vm.name}_OsDisk`, diskSizeGB: d.sizeGiB, sku: { name: d.sku }, managedBy: d.vm.name }) } : { err: `(ResourceNotFound) Disk ${name} not found.` }; },
    'disk update': ({ env, args, name, rg, res }) => {
      const d = findDisk(env, name, rg);
      if (!d) return { err: `(ResourceNotFound) Disk ${name} not found.` };
      const size = A(args, 'size-gb', 'z'); const sku = A(args, 'sku');
      if (d.os) {
        if (size !== undefined && Number(size) < d.sizeGiB) return { err: `(BadRequest) Disks can't be shrunk (current size ${d.sizeGiB} GiB).` };
        if (d.vm.props.powerState !== 'deallocated') return { err: '(OperationNotAllowed) Resizing the OS disk requires the VM to be deallocated (az vm deallocate).' };
        return res(updateResource(env, 'vm', d.vm.name, d.vm.resourceGroup, { props: { ...(size !== undefined ? { osDiskSizeGiB: size } : {}), ...(sku ? { osDiskType: sku } : {}) } }));
      }
      return res(updateChild(env, 'vm', d.vm.name, d.vm.resourceGroup, 'dataDisks', d.disk.name, { ...(size !== undefined ? { sizeGiB: size } : {}), ...(sku ? { sku } : {}) }));
    },
    'monitor autoscale create': ctx => {
      const r = baseAutoscaleCreate(ctx);
      if (!r.err) { const t = resolveTarget(ctx.env, A(ctx.args, 'resource'), ctx.rg, ['vmss', 'appServicePlan']); if (t) rememberAutoscale(ctx.env, ctx.name || `${t.name}-autoscale`, t); }
      return r;
    },
    'monitor autoscale rule create': ({ env, args, res }) => {
      const s = (env.autoscaleSettings || {})[lc(A(args, 'autoscale-name'))];
      if (!s) return { err: `(ResourceNotFound) Autoscale setting ${A(args, 'autoscale-name')} not found. Create it with az monitor autoscale create first.` };
      const m = /^\s*(.+?)\s*(>=|<=|>|<|==|!=)\s*([\d.]+)\s+(avg|min|max|total|count)\s+(\d+[mh])\s*$/i.exec(String(A(args, 'condition') || ''));
      if (!m) return { err: 'ERROR: --condition must look like "Percentage CPU > 70 avg 10m".' };
      const sc = list(A(args, 'scale'));
      const dirn = lc(sc[0]);
      if (!['out', 'in', 'to'].includes(dirn) || !sc[1]) return { err: 'ERROR: --scale must be "out <n>", "in <n>" or "to <n>" (optionally with a % suffix).' };
      s.rules.push({ metric: m[1], operator: m[2], threshold: Number(m[3]), aggregation: lc(m[4]), window: m[5], scale: `${dirn} ${sc[1]}` });
      if (s.type === 'vmss' && eqi(m[1], 'Percentage CPU')) {
        if (dirn === 'out' && /^>/.test(m[2])) return res(updateResource(env, 'vmss', s.target, s.resourceGroup, { props: { scaleOutCpu: m[3] } }));
        if (dirn === 'in' && /^</.test(m[2])) return res(updateResource(env, 'vmss', s.target, s.resourceGroup, { props: { scaleInCpu: m[3] } }));
      }
      log(env, 'Create autoscale rule', s.name, true, A(args, 'condition'));
      return { out: json(s.rules[s.rules.length - 1]) };
    },
    'webapp config set': ({ env, args, name, rg, res }) => {
      const p = {};
      if (args['always-on'] !== undefined) p.alwaysOn = yesNo(args['always-on']) !== false;
      if (A(args, 'min-tls-version')) p.minTlsVersion = String(A(args, 'min-tls-version'));
      if (A(args, 'ftps-state')) { const f = ({ allallowed: 'All allowed', ftpsonly: 'FTPS only', disabled: 'Disabled' })[lc(A(args, 'ftps-state'))]; if (!f) return { err: 'ERROR: --ftps-state must be AllAllowed, FtpsOnly or Disabled.' }; p.ftpsState = f; }
      return res(updateResource(env, 'webApp', name, rg, { props: p }));
    },
    'webapp config appsettings list': ({ env, name, rg }) => { const w = findRes(env, 'webApp', name, rg); return w ? { out: json(w.props.appSettings.map(s => ({ name: s.name, value: s.value, slotSetting: s.slotSetting }))) } : { err: 'Web app not found.' }; },
    // load balancing and DNS
    'network lb create': ctx => {
      const r = baseLbCreate(ctx);
      const fe = A(ctx.args, 'frontend-ip-name');
      if (r.err || !fe) return r;
      return ctx.res(updateResource(ctx.env, 'loadBalancer', ctx.name, ctx.rg, { props: { frontendName: fe } }));
    },
    'network lb outbound-rule create': ({ env, args, name, rg, res }) => {
      const lb = findRes(env, 'loadBalancer', A(args, 'lb-name'), rg);
      if (!lb) return { err: `Load balancer ${A(args, 'lb-name')} not found.` };
      const fe = list(A(args, 'frontend-ip-configs')).map(lastSeg);
      if (!fe.length) return { err: 'ERROR: the following arguments are required: --frontend-ip-configs' };
      if (fe.some(f => !eqi(f, lb.props.frontendName))) return { err: `(InvalidResourceReference) Frontend IP configuration ${fe.join(', ')} not found on ${lb.name} (frontend: ${lb.props.frontendName}).` };
      return res(addChild(env, 'loadBalancer', lb.name, lb.resourceGroup, 'outboundRules', { name, backendPool: lastSeg(A(args, 'address-pool')), protocol: ({ all: 'All', tcp: 'TCP', udp: 'UDP' })[lc(A(args, 'protocol') || 'all')] || A(args, 'protocol'), idleTimeout: A(args, 'idle-timeout'), allocatedPorts: A(args, 'outbound-ports') }));
    },
    'network lb show': ({ env, needRes }) => { const r = needRes('loadBalancer'); return r ? { out: showRes(env, r) } : { err: 'Load balancer not found.' }; },
    'network nic ip-config address-pool add': ({ env, args, rg, res }) => {
      const nic = A(args, 'nic-name');
      const vm = env.resources.find(r => r.type === 'vm' && (eqi(r.props.nic, nic) || eqi(`${r.name}VMNic`, nic)) && (!rg || eqi(r.resourceGroup, rg)));
      if (!vm) return { err: `(NotFound) Network interface ${nic} not found.` };
      const ipc = A(args, 'ip-config-name', 'n');
      if (!ipc) return { err: 'ERROR: the following arguments are required: --ip-config-name/-n' };
      const pool = lastSeg(A(args, 'address-pool'));
      const lbName = A(args, 'lb-name') || (/loadBalancers\/([^/]+)/i.exec(String(A(args, 'address-pool'))) || [])[1];
      const lb = findRes(env, 'loadBalancer', lbName);
      if (!lb) return { err: 'ERROR: specify --lb-name or the backend pool resource ID.' };
      const bp = lb.props.backendPools.find(b => eqi(b.name, pool));
      if (!bp) return { err: `Backend pool ${pool} not found on ${lb.name}.` };
      if ((bp.vms || []).some(v => eqi(v, vm.name))) return { err: `${nic} is already in backend pool ${bp.name}.` };
      return res(updateChild(env, 'loadBalancer', lb.name, lb.resourceGroup, 'backendPools', bp.name, { vms: [...(bp.vms || []), vm.name] }));
    },
    'network public-ip show': ({ env, needRes }) => { const r = needRes('publicIp'); return r ? { out: json({ id: armId(env, r), name: r.name, location: r.location, ipAddress: `20.${50 + (fakeGuid(r.name).charCodeAt(0) % 40)}.${fakeGuid(r.name).charCodeAt(1) % 250}.${10 + (fakeGuid(r.name).charCodeAt(2) % 200)}`, sku: { name: r.props.sku, tier: r.props.tier }, zones: r.props.zones }) } : { err: 'Public IP address not found.' }; },
    'network dns record-set a create': ({ env, args, rg, res }) => res(addChild(env, 'dnsZone', A(args, 'zone-name', 'z'), rg, 'records', { name: A(args, 'name', 'n'), type: 'A', ttl: A(args, 'ttl'), value: '', aliasTarget: lastSeg(A(args, 'target-resource')) || '' })),
    'network dns record-set txt add-record': ({ env, args, rg, res }) => { const v = A(args, 'value', 'v'); return res(addChild(env, 'dnsZone', A(args, 'zone-name', 'z'), rg, 'records', { name: A(args, 'record-set-name', 'n'), type: 'TXT', value: Array.isArray(v) ? v.join(' ') : v })); },
    'network dns record-set list': ({ env, args, rg }) => { const z = findRes(env, 'dnsZone', A(args, 'zone-name', 'z'), rg); return z ? { out: table(z.props.records.map(r => ({ Name: r.name, Type: r.type, TTL: r.ttl, Value: r.aliasTarget ? `alias → ${r.aliasTarget}` : r.value }))) } : { err: 'DNS zone not found.' }; },
    'network dns zone show': ({ env, needRes }) => { const r = needRes('dnsZone'); return r ? { out: json({ id: armId(env, r), name: r.name, nameServers: ['ns1-01.azure-dns.com.', 'ns2-01.azure-dns.net.', 'ns3-01.azure-dns.org.', 'ns4-01.azure-dns.info.'], numberOfRecordSets: r.props.records.length + 2 }) } : { err: 'DNS zone not found.' }; },
    // hybrid connectivity
    'network vnet-gateway create': ({ env, args, name, rg, loc, tags, res }) => {
      const pips = list(A(args, 'public-ip-addresses', 'public-ip-address')).map(lastSeg);
      const sku = A(args, 'sku') || 'VpnGw1AZ';
      if (/^VpnGw[1-5]$/i.test(sku)) return { err: `(NonAzSkusNotAllowedForVPNGateway) ${sku} (non-AZ SKU) can no longer be created. Use ${sku}AZ with a Standard public IP.` };
      return res(createResource(env, 'vnetGateway', { name, resourceGroup: rg, location: loc, tags, props: { vnet: lastSeg(A(args, 'vnet')), publicIp: pips[0], activeActive: pips.length > 1, gatewayType: ({ vpn: 'Vpn', expressroute: 'ExpressRoute' })[lc(A(args, 'gateway-type') || 'vpn')], vpnType: ({ routebased: 'RouteBased', policybased: 'PolicyBased' })[lc(A(args, 'vpn-type') || 'routebased')], sku, generation: A(args, 'vpn-gateway-generation') || (sku === 'Basic' ? 'Generation1' : 'Generation2'), bgp: A(args, 'asn') !== undefined, ...(A(args, 'asn') !== undefined ? { asn: A(args, 'asn') } : {}) } }));
    },
    'network vnet-gateway list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'vnetGateway' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, Type: r.props.gatewayType, Sku: r.props.sku, VNet: r.props.vnet, Location: r.location }))) }),
    'network local-gateway create': ({ env, args, name, rg, loc, tags, res }) => res(createResource(env, 'localNetworkGateway', { name, resourceGroup: rg, location: loc, tags, props: { gatewayIp: A(args, 'gateway-ip-address'), addressPrefixes: list(A(args, 'local-address-prefixes')) } })),
    'network vpn-connection create': ({ env, args, name, rg, loc, tags, res }) => {
      const gw = findRes(env, 'vnetGateway', lastSeg(A(args, 'vnet-gateway1')));
      const lgw = lastSeg(A(args, 'local-gateway2'));
      const gw2 = lastSeg(A(args, 'vnet-gateway2'));
      return res(createResource(env, 'vpnConnection', { name, resourceGroup: rg, location: loc || (gw ? gw.location : undefined), tags, props: { vnetGateway: lastSeg(A(args, 'vnet-gateway1')), localGateway: lgw || '', connectionType: lgw ? 'IPsec' : gw2 ? 'Vnet2Vnet' : 'IPsec', sharedKey: A(args, 'shared-key') || '', enableBgp: args['enable-bgp'] !== undefined && yesNo(args['enable-bgp']) !== false } }));
    },
    'network vpn-connection show': ({ env, needRes }) => { const r = needRes('vpnConnection'); return r ? { out: json({ id: armId(env, r), name: r.name, connectionType: r.props.connectionType, connectionStatus: 'Connected', virtualNetworkGateway1: r.props.vnetGateway, localNetworkGateway2: r.props.localGateway }) } : { err: 'Connection not found.' }; },
    'network vnet peering update': ({ env, args, name, rg, res }) => {
      const v = findRes(env, 'vnet', A(args, 'vnet-name'), rg);
      if (!v) return { err: 'Virtual network not found.' };
      const d = {};
      const set = args.set === undefined ? [] : Array.isArray(args.set) ? args.set : [args.set];
      const keys = { allowgatewaytransit: 'allowGatewayTransit', useremotegateways: 'useRemoteGateways', allowforwardedtraffic: 'allowForwardedTraffic', allowvirtualnetworkaccess: 'allowVnetAccess' };
      for (const s of set) { const m = /^(?:properties\.)?([A-Za-z]+)=(.*)$/.exec(s); if (!m || !keys[lc(m[1])]) return { err: `ERROR: unsupported --set ${s}. Supported: allowGatewayTransit, useRemoteGateways, allowForwardedTraffic, allowVirtualNetworkAccess.` }; d[keys[lc(m[1])]] = yesNo(m[2]) !== false; }
      [['allow-gateway-transit', 'allowGatewayTransit'], ['use-remote-gateways', 'useRemoteGateways'], ['allow-forwarded-traffic', 'allowForwardedTraffic'], ['allow-vnet-access', 'allowVnetAccess']].forEach(([f, k]) => { if (args[f] !== undefined) d[k] = yesNo(args[f]) !== false; });
      if (!Object.keys(d).length) return { err: 'ERROR: nothing to update. Use --set allowGatewayTransit=true (or useRemoteGateways / allowForwardedTraffic).' };
      return res(updateChild(env, 'vnet', v.name, v.resourceGroup, 'peerings', name, d));
    },
    // Network Watcher
    'network watcher test-ip-flow': ({ env, args, rg }) => {
      const r = ipFlowVerify(env, { vm: A(args, 'vm'), rg, direction: A(args, 'direction'), protocol: A(args, 'protocol'), local: A(args, 'local'), remote: A(args, 'remote') });
      return r.ok ? { out: json({ access: r.access, ruleName: r.ruleName }) } : { err: `(BadRequest) ${r.error}` };
    },
    'network watcher flow-log create': ({ env, args, name, rg, loc, tags, res }) => {
      if (A(args, 'nsg')) return { err: '(NsgFlowLogCreationBlocked) Creation of new NSG flow logs is no longer allowed (since 30 June 2025). Use --vnet to create a virtual network flow log.' };
      if (!loc) return { err: 'ERROR: the following arguments are required: --location/-l' };
      const v = findRes(env, 'vnet', lastSeg(A(args, 'vnet')), rg) || findRes(env, 'vnet', lastSeg(A(args, 'vnet')));
      if (!v) return { err: `Virtual network ${A(args, 'vnet')} not found.` };
      if (!findRg(env, 'NetworkWatcherRG')) { const g = createResourceGroup(env, { name: 'NetworkWatcherRG', location: loc }); if (!g.ok) return res(g); }
      const ta = A(args, 'traffic-analytics');
      return res(createResource(env, 'flowLog', { name, resourceGroup: 'NetworkWatcherRG', location: loc, tags, props: { targetType: 'Virtual network', target: v.name, storageAccount: lastSeg(A(args, 'storage-account')), retentionDays: A(args, 'retention'), trafficAnalytics: ta !== undefined && yesNo(ta) !== false, workspace: lastSeg(A(args, 'workspace')) || '', interval: A(args, 'interval') !== undefined ? String(A(args, 'interval')) : undefined, enabled: A(args, 'enabled') === undefined ? true : yesNo(A(args, 'enabled')) !== false } }));
    },
    'network watcher flow-log list': ({ env, loc }) => ({ out: table(env.resources.filter(r => r.type === 'flowLog' && (!loc || eqi(r.location, loc))).map(r => ({ Name: r.name, Target: r.props.target, StorageAccount: r.props.storageAccount, RetentionDays: r.props.retentionDays, TrafficAnalytics: r.props.trafficAnalytics }))) }),
  });
  // ---- added for AZ-305 labs 4-6 (additive): data platform, security & monitoring, event-driven commands ----
  const flagBool = (args, ...names) => { const v = A(args, ...names); if (v === undefined) return undefined; if (v === true) return true; return ['true', '1', 'yes', 'y', 't', 'enabled'].includes(lc(v)); };
  const reps = (args, ...names) => { for (const n of names) if (args._rep && args._rep[n]) return args._rep[n]; return []; };
  const kv = arr => Object.fromEntries((arr || []).map(x => { const i = String(x).indexOf('='); return i > 0 ? [String(x).slice(0, i), String(x).slice(i + 1)] : [String(x), '']; }));
  const parseJsonArg = (v, what) => { const raw = Array.isArray(v) ? v.join(' ') : String(v); if (/^@/.test(raw)) throw new Error(`${what}: file paths (@file.json) are not available in this simulated Cloud Shell. Pass the JSON inline in single quotes.`); try { return JSON.parse(raw); } catch (e) { throw new Error(`${what} must be valid JSON (wrap it in single quotes).`); } };
  const subnetFromArgs = (args, vnetFlag, subnetFlag) => { const s = String(A(args, subnetFlag) || ''); const m = /virtualNetworks\/([^/]+)\/subnets\/([^/]+)/i.exec(s); return m ? { vnet: m[1], subnet: m[2] } : { vnet: lastSeg(A(args, vnetFlag) || ''), subnet: s }; };
  const resolveId = (env, id) => { const sc = normalizeScope(env, String(id || '')); const m = /^res:([^:]+):([^:]*):(.+)$/.exec(sc); return m ? findRes(env, m[1], m[3], m[2] || null) || null : null; };
  const SQL_EDITION = { generalpurpose: 'GP', businesscritical: 'BC', hyperscale: 'HS' };
  function sqlSku(args) {
    let so = A(args, 'service-objective');
    const ed = A(args, 'edition', 'tier', 'e');
    if (!so && ed && SQL_EDITION[lc(ed)]) so = `${SQL_EDITION[lc(ed)]}${lc(A(args, 'compute-model')) === 'serverless' ? '_S' : ''}_${A(args, 'family', 'f') || 'Gen5'}_${A(args, 'capacity', 'c') || 2}`;
    else if (!so && ed) so = { basic: 'Basic', standard: 'S0', premium: 'P1' }[lc(ed)];
    if (!so) return undefined;
    const opts = T.sqlDatabase.fields.find(f => f.k === 'sku').options;
    return opts.find(o => eqi(o, so)) || opts.find(o => eqi(o.split(' ')[0], so)) || so;
  }
  const BSR = { local: 'Locally-redundant', zone: 'Zone-redundant', geo: 'Geo-redundant', geozone: 'Geo-zone-redundant' };
  function sqlDbProps(env, args) {
    const p = {};
    const sku = sqlSku(args); if (sku) p.sku = sku;
    const pool = A(args, 'elastic-pool'); if (pool !== undefined) p.elasticPoolName = pool === '' ? '' : lastSeg(pool);
    if (A(args, 'zone-redundant', 'z') !== undefined) p.zoneRedundant = flagBool(args, 'zone-redundant', 'z');
    const ha = A(args, 'ha-replicas', 'read-replicas'); if (ha !== undefined) p.haReplicas = ha;
    const b = A(args, 'backup-storage-redundancy', 'bsr'); if (b !== undefined) p.backupRedundancy = BSR[lc(b)] || b;
    return p;
  }
  function upsertChild(env, type, name, rg, ck, key, data) {
    const r = findRes(env, type, name, rg);
    if (!r) return fail(`${T[type].label} ${name} not found.`);
    return r.props[ck].some(c => eqi(c[T[type].children[ck].key], key)) ? updateChild(env, type, r.name, r.resourceGroup, ck, key, data) : addChild(env, type, r.name, r.resourceGroup, ck, data);
  }
  function appSettingsSet(env, type, args, name, rg, res) {
    const s = A(args, 'settings'); if (s === undefined) return { err: 'ERROR: --settings is required (NAME=VALUE ...).' };
    let last;
    for (const pair of (Array.isArray(s) ? s : [s])) { const i = String(pair).indexOf('='); if (i < 1) return { err: `ERROR: setting "${pair}" must be NAME=VALUE.` }; last = upsertChild(env, type, name, rg, 'appSettings', pair.slice(0, i), { name: pair.slice(0, i), value: pair.slice(i + 1) }); if (!last.ok) break; }
    return res(last);
  }
  const COSMOS_CONSISTENCY = { boundedstaleness: 'Bounded staleness', consistentprefix: 'Consistent prefix', eventual: 'Eventual', session: 'Session', strong: 'Strong' };
  const SEV = { sev0: '0 - Critical', sev1: '1 - Error', sev2: '2 - Warning', sev3: '3 - Informational', sev4: '4 - Verbose' };
  const DIAG_TYPES = Object.keys(T).filter(k => T[k].children && T[k].children.diagnosticSettings);
  Object.assign(CLI, {
    'sql elastic-pool create': ({ env, args, name, rg, tags, res }) => {
      const srv = findRes(env, 'sqlServer', A(args, 'server', 's'), rg);
      const ed = A(args, 'edition', 'tier', 'e') || 'GeneralPurpose';
      const edition = T.sqlElasticPool.fields[1].options.find(o => eqi(o, ed));
      if (!edition) return { err: `ERROR: --edition must be one of ${T.sqlElasticPool.fields[1].options.join(', ')}.` };
      if (A(args, 'family', 'f') && !eqi(A(args, 'family', 'f'), 'Gen5') && edition !== 'Basic' && edition !== 'Standard' && edition !== 'Premium') return { err: '(BadRequest) Gen4 hardware is retired. Use --family Gen5.' };
      return res(createResource(env, 'sqlElasticPool', { name, resourceGroup: rg, location: srv ? srv.location : undefined, tags, props: { server: A(args, 'server', 's'), edition, capacity: A(args, 'capacity', 'dtu', 'c'), dbMinCapacity: A(args, 'db-min-capacity', 'db-min-dtu', 'db-dtu-min'), dbMaxCapacity: A(args, 'db-max-capacity', 'db-max-dtu', 'db-dtu-max'), zoneRedundant: A(args, 'zone-redundant', 'z') !== undefined ? flagBool(args, 'zone-redundant', 'z') : undefined, haReplicas: A(args, 'ha-replicas', 'read-replicas') } }));
    },
    'sql elastic-pool update': ({ env, args, name, rg, res }) => { const p = {}; const ed = A(args, 'edition', 'tier', 'e'); if (ed) p.edition = T.sqlElasticPool.fields[1].options.find(o => eqi(o, ed)) || ed; [['capacity', 'capacity'], ['db-min-capacity', 'dbMinCapacity'], ['db-max-capacity', 'dbMaxCapacity'], ['ha-replicas', 'haReplicas']].forEach(([f, k]) => { if (A(args, f) !== undefined) p[k] = A(args, f); }); if (A(args, 'zone-redundant', 'z') !== undefined) p.zoneRedundant = flagBool(args, 'zone-redundant', 'z'); return res(updateResource(env, 'sqlElasticPool', name, rg, { props: p })); },
    'sql elastic-pool list': ({ env, args, rg }) => ({ out: table(env.resources.filter(r => r.type === 'sqlElasticPool' && (!rg || eqi(r.resourceGroup, rg)) && (!A(args, 'server', 's') || eqi(r.props.server, A(args, 'server', 's')))).map(r => ({ Name: r.name, Server: r.props.server, Edition: r.props.edition, Capacity: r.props.capacity, PerDbMin: r.props.dbMinCapacity, PerDbMax: r.props.dbMaxCapacity, ZoneRedundant: r.props.zoneRedundant }))) }),
    'sql db create': ({ env, args, name, rg, tags, res }) => {
      const srv = findRes(env, 'sqlServer', A(args, 'server', 's'), rg);
      const p = { server: A(args, 'server', 's'), ...sqlDbProps(env, args) };
      if (p.zoneRedundant === undefined) p.zoneRedundant = false;
      return res(createResource(env, 'sqlDatabase', { name, resourceGroup: rg, location: srv ? srv.location : undefined, tags, props: p }));
    },
    'sql db update': ({ env, args, name, rg, res }) => {
      const srv = A(args, 'server', 's');
      const db = env.resources.find(r => r.type === 'sqlDatabase' && eqi(r.name, name) && (!srv || eqi(r.props.server, srv)) && (!rg || eqi(r.resourceGroup, rg)));
      if (!db) return { err: `(ResourceNotFound) Database ${name} was not found on server ${srv}.` };
      return res(updateResource(env, 'sqlDatabase', db.name, db.resourceGroup, { props: sqlDbProps(env, args) }));
    },
    'sql db list': ({ env, args, rg }) => ({ out: table(env.resources.filter(r => r.type === 'sqlDatabase' && (!rg || eqi(r.resourceGroup, rg)) && (!A(args, 'server', 's') || eqi(r.props.server, A(args, 'server', 's')))).map(r => ({ Name: r.name, Server: r.props.server, Sku: r.props.sku, ElasticPool: r.props.elasticPoolName || '', ZoneRedundant: r.props.zoneRedundant }))) }),
    'sql server update': ({ env, args, name, rg, res }) => { const p = {}; if (A(args, 'enable-public-network', 'e') !== undefined) p.publicNetworkAccess = flagBool(args, 'enable-public-network', 'e') ? 'Selected networks' : 'Disabled'; if (A(args, 'minimal-tls-version') !== undefined) p.minimumTls = A(args, 'minimal-tls-version'); return res(updateResource(env, 'sqlServer', name, rg, { props: p })); },
    'cosmosdb create': ({ env, args, name, rg, tags, res }) => {
      const g = findRg(env, rg);
      let regions = reps(args, 'locations').map(vals => { const o = kv(vals); return { name: lc(o.regionName || o.regionname || ''), failoverPriority: Number(o.failoverPriority || o.failoverpriority || 0), zoneRedundant: lc(o.isZoneRedundant || o.iszoneredundant) === 'true' }; });
      if (!regions.length) regions = [{ name: g ? g.location : 'eastus', failoverPriority: 0, zoneRedundant: false }];
      const bad = regions.find(r => !LOC_KEYS.includes(r.name)); if (bad) return { err: `ERROR: "${bad.name}" is not a valid regionName.` };
      const prios = regions.map(r => r.failoverPriority);
      if (!prios.includes(0) || new Set(prios).size !== prios.length || prios.some(x => x >= regions.length)) return { err: '(BadRequest) Failover priorities must be unique, start at 0 (the write region) and be less than the number of regions.' };
      const write = regions.find(r => r.failoverPriority === 0);
      const caps = list(A(args, 'capabilities') || []).map(lc);
      const kind = lc(A(args, 'kind') || 'GlobalDocumentDB');
      const api = kind === 'mongodb' ? 'MongoDB (RU)' : caps.includes('enablecassandra') ? 'Cassandra' : caps.includes('enabletable') ? 'Table' : caps.includes('enablegremlin') ? 'Gremlin' : 'NoSQL';
      const cons = A(args, 'default-consistency-level');
      if (cons !== undefined && !COSMOS_CONSISTENCY[lc(cons)]) return { err: 'ERROR: --default-consistency-level must be BoundedStaleness, ConsistentPrefix, Eventual, Session or Strong.' };
      const bp = lc(A(args, 'backup-policy-type') || ''); const tier = lc(A(args, 'continuous-tier') || 'continuous30days');
      const p = { api, capacityMode: caps.includes('enableserverless') ? 'Serverless' : 'Provisioned throughput', consistency: cons ? COSMOS_CONSISTENCY[lc(cons)] : undefined, multiRegionWrites: flagBool(args, 'enable-multiple-write-locations') === true, serviceManagedFailover: A(args, 'enable-automatic-failover') === undefined ? undefined : flagBool(args, 'enable-automatic-failover'), availabilityZones: write.zoneRedundant, publicNetworkAccess: A(args, 'public-network-access') ? (lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'Enabled') : undefined, backupPolicy: bp === 'continuous' ? (tier === 'continuous7days' ? 'Continuous (7 days)' : 'Continuous (30 days)') : bp === 'periodic' ? 'Periodic' : undefined, regions: regions.filter(r => r !== write) }; // the write region is the account location; regions holds the replicas (priority >= 1)
      return res(createResource(env, 'cosmosAccount', { name, resourceGroup: rg, location: write.name, tags, props: p }));
    },
    'cosmosdb update': ({ env, args, name, rg, res }) => { const p = {}; const cons = A(args, 'default-consistency-level'); if (cons) p.consistency = COSMOS_CONSISTENCY[lc(cons)] || cons; if (A(args, 'enable-multiple-write-locations') !== undefined) p.multiRegionWrites = flagBool(args, 'enable-multiple-write-locations'); if (A(args, 'enable-automatic-failover') !== undefined) p.serviceManagedFailover = flagBool(args, 'enable-automatic-failover'); if (A(args, 'public-network-access')) p.publicNetworkAccess = lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'Enabled'; return res(updateResource(env, 'cosmosAccount', name, rg, { props: p })); },
    'cosmosdb sql database create': ({ env, args, name, rg, res }) => res(addChild(env, 'cosmosAccount', A(args, 'account-name', 'a'), rg, 'sqlDatabases', { name })),
    'cosmosdb sql container create': ({ env, args, name, rg, res }) => {
      const pk = A(args, 'partition-key-path', 'p');
      if (Array.isArray(pk)) return { err: 'ERROR: give a single --partition-key-path (for example /customerId).' };
      const max = A(args, 'max-throughput'); const thr = A(args, 'throughput');
      return res(addChild(env, 'cosmosAccount', A(args, 'account-name', 'a'), rg, 'containers', { name, database: A(args, 'database-name', 'd'), partitionKey: pk, throughputMode: max !== undefined ? 'Autoscale' : 'Manual', maxThroughput: max !== undefined ? max : undefined, throughput: thr !== undefined ? thr : undefined, defaultTtl: A(args, 'ttl') }));
    },
    'storage fs create': ({ env, args, name, res }) => { const acc = findRes(env, 'storageAccount', A(args, 'account-name')); if (!acc) return { err: `Storage account ${A(args, 'account-name')} not found.` }; if (!acc.props.hierarchicalNamespace) return { err: `(FeatureNotSupported) ${acc.name} does not have a hierarchical namespace. File systems (az storage fs) require Data Lake Storage.` }; const pa = A(args, 'public-access'); return res(addChild(env, 'storageAccount', acc.name, acc.resourceGroup, 'containers', { name, publicAccess: !pa || lc(pa) === 'off' ? 'None' : lc(pa) === 'file' ? 'Blob' : 'Container' })); },
    'network private-endpoint create': ({ env, args, name, rg, loc, tags, res }) => {
      const tgt = resolveId(env, A(args, 'private-connection-resource-id'));
      if (!tgt) return { err: 'ERROR: --private-connection-resource-id must be the resource ID of an existing resource.' };
      if (!PE_GROUPS[tgt.type]) return { err: `(BadRequest) ${T[tgt.type].label} does not support private endpoints in this simulator.` };
      if (!A(args, 'connection-name')) return { err: 'ERROR: the following arguments are required: --connection-name' };
      const { vnet, subnet } = subnetFromArgs(args, 'vnet-name', 'subnet');
      const v = findRes(env, 'vnet', vnet);
      return res(createResource(env, 'privateEndpoint', { name, resourceGroup: rg, location: loc || (v ? v.location : undefined), tags, props: { targetType: tgt.type, target: tgt.name, groupId: lastSeg(A(args, 'group-id', 'group-ids')), vnet, subnet, integrateDns: false } }));
    },
    'network private-endpoint dns-zone-group create': ({ env, args, rg, res }) => {
      const pe = findRes(env, 'privateEndpoint', A(args, 'endpoint-name'), rg);
      if (!pe) return { err: `Private endpoint ${A(args, 'endpoint-name')} not found.` };
      const zone = findRes(env, 'privateDnsZone', lastSeg(A(args, 'private-dns-zone')));
      if (!zone) return { err: `(NotFound) Private DNS zone ${lastSeg(A(args, 'private-dns-zone'))} not found. Create it first with az network private-dns zone create.` };
      setPeDnsZone(env, pe, zone);
      log(env, 'Create private DNS zone group', `${pe.name}/${A(args, 'name', 'n')}`, true);
      return { out: showRes(env, pe) };
    },
    'network private-endpoint list': ({ env, rg }) => ({ out: table(env.resources.filter(r => r.type === 'privateEndpoint' && (!rg || eqi(r.resourceGroup, rg))).map(r => ({ Name: r.name, Target: r.props.target, GroupId: r.props.groupId, Subnet: `${r.props.vnet}/${r.props.subnet}`, PrivateIp: r.props.privateIp, DnsZone: r.props.privateDnsZone }))) }),
    'monitor log-analytics workspace table update': ({ env, args, name, rg, res }) => {
      const ws = findRes(env, 'logAnalytics', A(args, 'workspace-name'), rg);
      if (!ws) return { err: `Workspace ${A(args, 'workspace-name')} not found.` };
      const cur = ws.props.tables.find(t => eqi(t.name, name));
      const ret = A(args, 'retention-time'); const tot = A(args, 'total-retention-time');
      const d = { name, plan: A(args, 'plan') ? (lc(A(args, 'plan')) === 'basic' ? 'Basic' : 'Analytics') : undefined, retentionDays: ret === undefined ? (cur ? undefined : ws.props.retentionDays) : (Number(ret) === -1 ? ws.props.retentionDays : ret), totalRetentionDays: tot === undefined ? (cur ? undefined : (ret !== undefined ? ret : ws.props.retentionDays)) : (Number(tot) === -1 ? (ret !== undefined ? ret : ws.props.retentionDays) : tot) };
      Object.keys(d).forEach(k => { if (d[k] === undefined) delete d[k]; });
      return res(upsertChild(env, 'logAnalytics', ws.name, ws.resourceGroup, 'tables', name, d));
    },
    'monitor diagnostic-settings create': ({ env, args, name, rg, res }) => {
      const t = resolveTarget(env, A(args, 'resource'), rg, DIAG_TYPES);
      if (!t) return { err: 'ERROR: --resource must be the resource ID (or name, with -g) of a resource that supports diagnostic settings.' };
      const ws = A(args, 'workspace'); if (!ws) return { err: 'ERROR: this simulator supports Log Analytics destinations: give --workspace <name or resource ID>.' };
      let logs = 'None'; let metrics = false;
      const parseList = (v, what) => { if (v === undefined) return []; const raw = Array.isArray(v) ? v.join(' ') : String(v); try { return JSON.parse(raw); } catch (e) { return raw.split('},').map(x => ({ categoryGroup: (/categoryGroup\s*:\s*"?(\w+)/i.exec(x) || [])[1], category: (/category\s*:\s*"?(\w+)/i.exec(x) || [])[1], enabled: !/enabled\s*:\s*false/i.test(x) })); } };
      const ls = parseList(A(args, 'logs'), '--logs').filter(x => x && x.enabled !== false);
      if (ls.some(x => eqi(x.categoryGroup, 'allLogs'))) logs = 'allLogs'; else if (ls.some(x => eqi(x.categoryGroup, 'audit'))) logs = 'audit'; else if (ls.some(x => x.category)) logs = 'Selected categories';
      metrics = parseList(A(args, 'metrics'), '--metrics').some(x => x && x.enabled !== false && eqi(x.category, 'AllMetrics'));
      return res(addChild(env, t.type, t.name, t.resourceGroup, 'diagnosticSettings', { name, workspace: lastSeg(ws), logs, metrics, destinationTable: flagBool(args, 'export-to-resource-specific') ? 'Resource specific' : 'Azure diagnostics' }));
    },
    'monitor diagnostic-settings list': ({ env, args, rg }) => { const t = resolveTarget(env, A(args, 'resource'), rg, DIAG_TYPES); if (!t) return { err: 'Resource not found.' }; return { out: table(t.props.diagnosticSettings.map(d => ({ Name: d.name, Workspace: d.workspace, Logs: d.logs, AllMetrics: d.metrics, Table: d.destinationTable }))) }; },
    'policy remediation create': ({ env, args, name, res }) => res(remediatePolicy(env, lastSeg(A(args, 'policy-assignment', 'a')), name)),
    'monitor alert-processing-rule create': ({ env, args, name, rg, res }) => {
      const type = lc(A(args, 'rule-type'));
      if (!['addactiongroups', 'removeallactiongroups'].includes(type)) return { err: 'ERROR: --rule-type must be AddActionGroups or RemoveAllActionGroups.' };
      const sc = normalizeScope(env, String(Array.isArray(A(args, 'scopes')) ? A(args, 'scopes')[0] : A(args, 'scopes') || ''));
      const scope = sc === 'sub' ? 'subscription' : /^rg:/.test(sc) ? sc.slice(3) : /^res:/.test(sc) ? sc.split(':').pop() : '';
      if (!scope) return { err: 'ERROR: --scopes must be a subscription, resource group or resource ID.' };
      const fs2 = A(args, 'filter-severity'); const fsv = fs2 === undefined ? [] : (Array.isArray(fs2) ? fs2 : [fs2]);
      if (fsv.length && !eqi(fsv[0], 'Equals')) return { err: 'ERROR: this simulator supports --filter-severity Equals Sev0 [Sev1 ...].' };
      const sev = fsv.slice(1).map(s => SEV[lc(s)]); if (sev.some(x => !x)) return { err: 'ERROR: severities are Sev0, Sev1, Sev2, Sev3 and Sev4.' };
      const ag = A(args, 'action-groups');
      if (type === 'addactiongroups' && !ag) return { err: 'ERROR: --action-groups is required for AddActionGroups.' };
      return res(createResource(env, 'alertProcessingRule', { name, resourceGroup: rg, props: { scope, filterSeverity: sev, ruleType: type === 'addactiongroups' ? 'Apply action group' : 'Suppress notifications', actionGroup: ag ? lastSeg(ag) : undefined, enabled: A(args, 'enabled') === undefined ? true : flagBool(args, 'enabled') } }));
    },
    'monitor action-group create': ({ env, args, name, rg, tags, res }) => {
      const acts = reps(args, 'action', 'actions', 'a');
      const recs = [];
      for (const v of acts) {
        const t = lc(v[0]);
        if (t === 'email') recs.push({ name: v[1], type: 'Email', value: v[2] });
        else if (t === 'sms') recs.push({ name: v[1], type: 'SMS', value: `+${v[2]} ${v[3]}` });
        else if (t === 'webhook') recs.push({ name: v[1], type: 'Webhook', value: v[2] });
        else return { err: `ERROR: this simulator supports --action email|sms|webhook (got ${v[0]}).` };
        if (!recs[recs.length - 1].name || !recs[recs.length - 1].value || (t === 'sms' && !v[3])) return { err: `ERROR: usage --action ${t} NAME ${t === 'sms' ? 'COUNTRY_CODE PHONE_NUMBER' : t === 'email' ? 'EMAIL_ADDRESS' : 'URI'}` };
      }
      const r = createResource(env, 'actionGroup', { name, resourceGroup: rg, tags, props: { shortName: A(args, 'short-name', 'group-short-name') || name.slice(0, 12) } });
      if (!r.ok) return res(r);
      for (const rc of recs) { const x = addChild(env, 'actionGroup', name, rg, 'receivers', rc); if (!x.ok) { env.resources = env.resources.filter(z => z !== r.item); return res(x); } }
      return res(r);
    },
    'security pricing create': ({ env, args, name, res }) => {
      const tier = lc(A(args, 'tier')) === 'standard' ? 'Standard' : lc(A(args, 'tier')) === 'free' ? 'Free' : null;
      if (!tier) return { err: 'ERROR: --tier must be Standard or Free.' };
      const ext = {}; reps(args, 'extensions').forEach(v => { const o = kv(v); if (o.name) ext[lc(o.name)] = lc(o.isEnabled || o.isenabled) === 'true'; });
      const p = { tier, subPlan: A(args, 'subplan') || '' };
      if ('onuploadmalwarescanning' in ext) p.malwareScanning = ext.onuploadmalwarescanning;
      if ('sensitivedatadiscovery' in ext) p.sensitiveDataDiscovery = ext.sensitivedatadiscovery;
      let r = findRes(env, 'defenderPlan', name);
      let created = null;
      if (!r) { const c = createResource(env, 'defenderPlan', { name }); if (!c.ok) return res(c); r = created = c.item; }
      const u = updateResource(env, 'defenderPlan', r.name, '', { props: p });
      if (!u.ok && created) env.resources = env.resources.filter(z => z !== created);
      return res(u);
    },
    'security pricing list': ({ env }) => ({ out: table(env.resources.filter(r => r.type === 'defenderPlan').map(r => ({ Name: r.name, PricingTier: r.props.tier, SubPlan: r.props.subPlan || '' }))) }),
    'webapp vnet-integration add': ({ env, args, name, rg, res }) => { const s = subnetFromArgs(args, 'vnet', 'subnet'); return res(updateResource(env, 'webApp', name, rg, { props: { vnetIntegrationSubnet: `${s.vnet}/${s.subnet}` } })); },
    'servicebus namespace create': ({ env, args, name, rg, loc, tags, res }) => { const sku = A(args, 'sku') || 'Standard'; return res(createResource(env, 'serviceBusNamespace', { name, resourceGroup: rg, location: loc, tags, props: { sku: T.serviceBusNamespace.fields[0].options.find(o => eqi(o, sku)) || sku, capacity: A(args, 'capacity') !== undefined ? String(A(args, 'capacity')) : undefined, publicNetworkAccess: A(args, 'public-network-access') ? (lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'Enabled') : undefined, minimumTls: A(args, 'minimum-tls-version', 'min-tls') } })); },
    'servicebus namespace update': ({ env, args, name, rg, res }) => { const p = {}; const sku = A(args, 'sku'); if (sku) p.sku = T.serviceBusNamespace.fields[0].options.find(o => eqi(o, sku)) || sku; if (A(args, 'capacity') !== undefined) p.capacity = String(A(args, 'capacity')); if (A(args, 'public-network-access')) p.publicNetworkAccess = lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'Enabled'; return res(updateResource(env, 'serviceBusNamespace', name, rg, { props: p })); },
    'servicebus queue create': ({ env, args, name, rg, res }) => res(addChild(env, 'serviceBusNamespace', A(args, 'namespace-name'), rg, 'queues', { name, requiresSession: flagBool(args, 'enable-session'), duplicateDetection: flagBool(args, 'enable-duplicate-detection', 'duplicate-detection'), duplicateDetectionWindow: A(args, 'duplicate-detection-history-time-window', 'd'), maxDeliveryCount: A(args, 'max-delivery-count'), deadLetterOnExpiration: flagBool(args, 'enable-dead-lettering-on-message-expiration', 'message-expiration'), lockDuration: A(args, 'lock-duration'), maxMessageSizeKb: A(args, 'max-message-size-in-kilobytes', 'max-message-size') })),
    'servicebus queue list': ({ env, args, rg }) => { const n = findRes(env, 'serviceBusNamespace', A(args, 'namespace-name'), rg); return n ? { out: table(n.props.queues.map(q => ({ Name: q.name, RequiresSession: q.requiresSession, DuplicateDetection: q.duplicateDetection, MaxDeliveryCount: q.maxDeliveryCount }))) } : { err: 'Namespace not found.' }; },
    'servicebus topic create': ({ env, args, name, rg, res }) => res(addChild(env, 'serviceBusNamespace', A(args, 'namespace-name'), rg, 'topics', { name, duplicateDetection: flagBool(args, 'enable-duplicate-detection', 'duplicate-detection'), maxMessageSizeKb: A(args, 'max-message-size-in-kilobytes', 'max-message-size') })),
    'servicebus topic subscription create': ({ env, args, name, rg, res }) => res(addChild(env, 'serviceBusNamespace', A(args, 'namespace-name'), rg, 'subscriptions', { name, topic: A(args, 'topic-name'), requiresSession: flagBool(args, 'enable-session'), maxDeliveryCount: A(args, 'max-delivery-count'), deadLetterOnExpiration: flagBool(args, 'enable-dead-lettering-on-message-expiration', 'message-expiration'), forwardTo: A(args, 'forward-to') })),
    'servicebus topic subscription rule create': ({ env, args, rg, res }) => {
      const ns = findRes(env, 'serviceBusNamespace', A(args, 'namespace-name'), rg); if (!ns) return { err: 'Namespace not found.' };
      const sub = ns.props.subscriptions.find(s => eqi(s.name, A(args, 'subscription-name')) && eqi(s.topic, A(args, 'topic-name')));
      if (!sub) return { err: `Subscription ${A(args, 'subscription-name')} not found on topic ${A(args, 'topic-name')}.` };
      const f = A(args, 'filter-sql-expression'); if (f === undefined || f === true) return { err: 'ERROR: --filter-sql-expression is required for a SQL filter rule.' };
      return res(updateChild(env, 'serviceBusNamespace', ns.name, ns.resourceGroup, 'subscriptions', sub.name, { filterSql: Array.isArray(f) ? f.join(' ') : f }));
    },
    'eventgrid system-topic create': ({ env, args, name, rg, loc, tags, res }) => {
      const tt = T.eventGridSystemTopic.fields[0].options.find(o => eqi(o, A(args, 'topic-type')));
      if (!tt) return { err: `ERROR: --topic-type must be one of ${T.eventGridSystemTopic.fields[0].options.join(', ')}.` };
      const src = resolveId(env, A(args, 'source'));
      return res(createResource(env, 'eventGridSystemTopic', { name, resourceGroup: rg, location: loc || (src ? src.location : undefined), tags, props: { topicType: tt, source: src ? src.name : lastSeg(A(args, 'source')), systemAssignedIdentity: A(args, 'mi-system-assigned') !== undefined } }));
    },
    'eventgrid system-topic event-subscription create': ({ env, args, name, rg, res }) => {
      const et = lc(A(args, 'endpoint-type') || 'webhook'); const ep = String(A(args, 'endpoint') || '');
      let endpoint = ep; let fn = '';
      let m = /\/sites\/([^/]+)\/functions\/([^/]+)/i.exec(ep); if (et === 'azurefunction') { if (!m) return { err: 'ERROR: for --endpoint-type azurefunction, --endpoint is the function resource ID (…/sites/<app>/functions/<function>).' }; endpoint = m[1]; fn = m[2]; }
      m = /\/namespaces\/([^/]+)\/(queues|topics)\/([^/]+)/i.exec(ep); if (/^servicebus/.test(et) && m) endpoint = `${m[1]}/${m[3]}`;
      const dl = A(args, 'deadletter-endpoint'); const dm = dl ? /storageAccounts\/([^/]+)\/blobServices\/default\/containers\/([^/]+)/i.exec(dl) : null;
      if (dl && !dm) return { err: 'ERROR: --deadletter-endpoint must be the resource ID of a blob container (…/storageAccounts/<account>/blobServices/default/containers/<container>).' };
      const types = A(args, 'included-event-types');
      return res(addChild(env, 'eventGridSystemTopic', A(args, 'system-topic-name'), rg, 'eventSubscriptions', { name, endpointType: et, endpoint, functionName: fn, includedEventTypes: types === undefined ? [] : list(types), subjectBeginsWith: A(args, 'subject-begins-with') || '', subjectEndsWith: A(args, 'subject-ends-with') || '', deadletterContainer: dm ? `${dm[1]}/${dm[2]}` : '', maxDeliveryAttempts: A(args, 'max-delivery-attempts') }));
    },
    'functionapp create': ({ env, args, name, rg, tags, res }) => {
      const flexLoc = A(args, 'flexconsumption-location', 'f'); const consLoc = A(args, 'consumption-plan-location', 'c'); const plan = A(args, 'plan', 'p');
      const st = findRes(env, 'storageAccount', lastSeg(A(args, 'storage-account', 's')));
      const rt = lc(A(args, 'runtime') || 'dotnet-isolated'); const ver = A(args, 'runtime-version');
      if (flexLoc && rt === 'dotnet') return { err: '(BadRequest) Flex Consumption supports only the .NET isolated worker model. Use --runtime dotnet-isolated.' };
      const runtime = T.functionApp.fields[1].options.find(o => eqi(o.split(' ')[0], rt) && (!ver || eqi(o.split(' ')[1], String(ver)) || eqi(o.split(' ')[1], `${ver}.0`)));
      if (!runtime) return { err: `ERROR: runtime ${rt}${ver ? ` ${ver}` : ''} is not available. Supported: ${T.functionApp.fields[1].options.join(', ')}.` };
      const hostingPlan = flexLoc ? 'Flex Consumption' : consLoc ? 'Consumption' : plan ? 'Functions Premium' : null;
      if (!hostingPlan) return { err: 'ERROR: give --flexconsumption-location, --consumption-plan-location or --plan.' };
      const ai = A(args, 'assign-identity');
      return res(createResource(env, 'functionApp', { name, resourceGroup: rg, location: lc(flexLoc || consLoc || (st ? st.location : '')) || undefined, tags, props: { hostingPlan, runtime, storageAccount: st ? st.name : lastSeg(A(args, 'storage-account', 's')), instanceMemoryMb: A(args, 'instance-memory') !== undefined ? String(A(args, 'instance-memory')) : undefined, maxInstances: A(args, 'maximum-instance-count'), systemAssignedIdentity: ai !== undefined && (ai === true || /\[system\]/i.test(String(ai))) } }));
    },
    'functionapp identity assign': ({ env, name, rg, res }) => res(updateResource(env, 'functionApp', name, rg, { props: { systemAssignedIdentity: true } })),
    'functionapp vnet-integration add': ({ env, args, name, rg, res }) => { const s = subnetFromArgs(args, 'vnet', 'subnet'); return res(updateResource(env, 'functionApp', name, rg, { props: { vnetIntegrationSubnet: `${s.vnet}/${s.subnet}` } })); },
    'functionapp config appsettings set': ({ env, args, name, rg, res }) => appSettingsSet(env, 'functionApp', args, name, rg, res),
    'apim create': ({ env, args, name, rg, loc, tags, res }) => { const sku = A(args, 'sku-name') || 'Developer'; const vn = A(args, 'virtual-network', 'v') || 'None'; return res(createResource(env, 'apiManagement', { name, resourceGroup: rg, location: loc, tags, props: { sku: T.apiManagement.fields[0].options.find(o => eqi(o, sku)) || sku, capacity: A(args, 'sku-capacity'), publisherEmail: A(args, 'publisher-email'), publisherName: A(args, 'publisher-name'), vnetType: ['None', 'External', 'Internal'].find(o => eqi(o, vn)) || vn } })); },
    'apim update': ({ env, args, name, rg, res }) => {
      const p = {}; const sku = A(args, 'sku-name'); if (sku) p.sku = T.apiManagement.fields[0].options.find(o => eqi(o, sku)) || sku;
      if (A(args, 'sku-capacity') !== undefined) p.capacity = A(args, 'sku-capacity');
      const vn = A(args, 'virtual-network', 'v'); if (vn) p.vnetType = ['None', 'External', 'Internal'].find(o => eqi(o, vn)) || vn;
      const sets = args.set === undefined ? [] : (Array.isArray(args.set) ? args.set : [args.set]);
      for (const s of sets) { const m = /^virtualNetworkConfiguration\.subnetResourceId=.*virtualNetworks\/([^/]+)\/subnets\/([^/]+)$/i.exec(s); if (m) { p.vnet = m[1]; p.subnet = m[2]; } else return { err: `ERROR: this simulator supports --set virtualNetworkConfiguration.subnetResourceId=<subnet ID> (got ${s}).` }; }
      return res(updateResource(env, 'apiManagement', name, rg, { props: p }));
    },
    'redisenterprise create': ({ env, args, rg, loc, tags, res }) => {
      const name = A(args, 'cluster-name', 'name', 'n');
      const sku = T.managedRedis.fields[0].options.find(o => eqi(o, A(args, 'sku')));
      if (!sku) return { err: /^enterprise/i.test(A(args, 'sku') || '') ? '(BadRequest) The Enterprise and Enterprise Flash tiers of Azure Cache for Redis are retiring (31 March 2027). Choose an Azure Managed Redis SKU such as Balanced_B5.' : `ERROR: --sku must be an Azure Managed Redis SKU (${T.managedRedis.fields[0].options.join(', ')}).` };
      const mods = []; reps(args, 'modules', 'module').forEach(v => v.forEach(x => { const m = /^name=(.+)$/i.exec(x); if (m) mods.push(m[1].replace(/"/g, '')); }));
      const cp = A(args, 'clustering-policy');
      return res(createResource(env, 'managedRedis', { name, resourceGroup: rg, location: loc, tags, props: { sku, highAvailability: A(args, 'high-availability') === undefined ? true : lc(A(args, 'high-availability')) === 'enabled', publicNetworkAccess: A(args, 'public-network-access') ? (lc(A(args, 'public-network-access')) === 'disabled' ? 'Disabled' : 'Enabled') : undefined, clusteringPolicy: cp ? T.managedRedis.fields[3].options.find(o => eqi(o, cp)) || cp : undefined, modules: mods, minimumTls: A(args, 'minimum-tls-version') } }));
    },
  });
  // Azure Policy deployIfNotExists support (managed identity, remediation, compliance) – used by hooks in assignPolicy/compliance.
  function policyIdentity(env, def, a, d) {
    if (d.identity) {
      const loc = lc(d.identityLocation || '');
      if (!loc) return 'A location (--location) is required for the assignment\'s managed identity.';
      if (!LOC_KEYS.includes(loc)) return `"${d.identityLocation}" is not a valid region.`;
      a.identity = 'SystemAssigned'; a.identityLocation = loc;
    }
    if (def.effect === 'DeployIfNotExists' && !a.identity) return `"${def.name}" uses the DeployIfNotExists effect, so the assignment needs a managed identity (--mi-system-assigned and --location).`;
    if (def.id === 'diag-keyvault-la') {
      const ws = findRes(env, 'logAnalytics', lastSeg(a.params.logAnalytics));
      if (!ws) return `Log Analytics workspace ${a.params.logAnalytics} was not found.`;
      a.params.logAnalytics = ws.name;
      const cg = ['audit', 'allLogs'].find(x => eqi(x, a.params.categoryGroup));
      if (!cg) return 'categoryGroup must be audit or allLogs.';
      a.params.categoryGroup = cg;
    }
    if (d.role) {
      if (!a.identity) return '--role requires a managed identity (--mi-system-assigned).';
      const role = ROLE_NAMES.find(r => eqi(r, d.role));
      if (!role) return `Role "${d.role}" not found.`;
      const scope = canonicalScope(env, normalizeScope(env, d.identityScope || a.scope));
      if (!scopeExists(env, scope)) return `Identity scope ${scope} does not exist.`;
      env.roleAssignments.push({ id: uid(), principal: a.name, principalType: 'Managed identity (policy assignment)', role, scope, condition: '' });
    }
    a.remediations = [];
    return null;
  }
  function policyCanDeploy(env, a) {
    const def = POLICIES.find(p => p.id === a.policy) || {};
    const chain = scopeChain(env, a.scope);
    return !!a.identity && (def.roles || []).every(role => env.roleAssignments.some(r => eqi(r.principal, a.name) && r.role === role && chain.includes(r.scope)));
  }
  function kvDiagOk(a, kvr) { return kvr.props.diagnosticSettings.some(s => eqi(s.workspace, a.params.logAnalytics) && (s.logs === 'allLogs' || s.logs === a.params.categoryGroup)); }
  function deployKvDiag(env, a, kvr) {
    if (kvDiagOk(a, kvr)) return false;
    const nm = a.params.diagnosticSettingName || 'setByPolicy-LogAnalytics';
    kvr.props.diagnosticSettings = kvr.props.diagnosticSettings.filter(s => !eqi(s.name, nm));
    kvr.props.diagnosticSettings.push({ name: nm, workspace: a.params.logAnalytics, logs: a.params.categoryGroup, metrics: false, destinationTable: 'Azure diagnostics' });
    log(env, 'Deploy diagnostic setting (policy)', `${kvr.name}/${nm}`, true, a.name);
    return true;
  }
  function remediatePolicy(env, assignment, remName) {
    const a = env.policyAssignments.find(x => eqi(x.name, assignment) || x.id === assignment);
    if (!a) return fail(`Policy assignment ${assignment} not found.`);
    const def = POLICIES.find(p => p.id === a.policy) || {};
    if (def.effect !== 'DeployIfNotExists') return fail('Remediation tasks apply only to deployIfNotExists and modify policies.');
    if (!policyCanDeploy(env, a)) return fail(`The assignment's managed identity needs the ${(def.roles || []).join(', ')} role at the assignment scope (or above). Assign the role, then create the remediation task again.`);
    let n = 0;
    if (a.policy === 'diag-keyvault-la') env.resources.filter(r => r.type === 'keyVault' && scopeChain(env, scopeOf(r)).includes(a.scope)).forEach(r => { if (deployKvDiag(env, a, r)) n++; });
    const task = { name: remName || `${a.name}-remediation`, policyAssignment: a.name, provisioningState: 'Succeeded', deploymentSummary: { totalDeployments: n, successfulDeployments: n, failedDeployments: 0 } };
    a.remediations = [...(a.remediations || []), task];
    log(env, 'Create remediation task', task.name, true, `${n} resource(s) remediated`);
    return done({ item: task });
  }
  function policyCompliance(env, a, ids) {
    if (a.policy === 'diag-keyvault-la') env.resources.filter(r => r.type === 'keyVault' && scopeChain(env, scopeOf(r)).includes(a.scope) && !kvDiagOk(a, r)).forEach(r => ids.push(r.name));
  }
  const CLI_HELP = [
    'Simulated Azure Cloud Shell (Bash) – supported Azure CLI commands:',
    '',
    ...Object.keys(CLI).map(k => `  az ${k}`),
    '',
    'Common parameters: --name/-n, --resource-group/-g, --location/-l, --tags key=value …',
    'Example: az network vnet create -g RG1 -n VNet1 --address-prefixes 10.1.0.0/16 --subnet-name app --subnet-prefixes 10.1.1.0/24',
  ].join('\n');

  return {
    TYPES: T, LOCATIONS, LOC_KEYS, PAIRS, ROLES, ROLE_NAMES, POLICIES, VM_SIZES, SERVICE_TAGS,
    initialEnv, normalizeResource, clone, parseCidr, cidrOverlap, cidrWithin, describeScope, normalizeScope, scopeOf, armId, peeringState,
    createResourceGroup, updateResourceGroup, deleteResourceGroup,
    createResource, updateResource, deleteResource, addChild, updateChild, removeChild, vmPower,
    createUser, inviteGuest, updateUser, deleteUser, createGroup, updateGroup, addMember, removeMember, deleteGroup, parseRule,
    createManagementGroup, updateManagementGroup, deleteManagementGroup, moveSubscription,
    assignRole, removeRole, createLock, removeLock, assignPolicy, removePolicy, compliance, effectiveRoles, effectiveLocks,
    gradeTask, gradeLab, validateLab, evaluateCheck, matchWhere,
    childAction, ipFlowVerify, findDisk,
    cli, cliCommands: () => Object.keys(CLI),
  };
});
