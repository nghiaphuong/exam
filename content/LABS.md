# Lab specification

Labs are simulated hands-on exercises. Each lab is a JSON file under
`content/<certId>/labs/lab-NN.json`. It runs in `public/js/lab/engine.js` (UMD module
`LabEngine`), with the portal UI in `public/js/lab/portal.js`. The candidate works in a simulated
Azure portal (forms generated from `LabEngine.TYPES`) or in a simulated Cloud Shell
(`LabEngine.cli(env, line)`, a subset of the az CLI). Each task is graded by its `checks`.

Validate after every edit:

```bash
node scripts/check-content.js <certId>     # schema + LabEngine.validateLab
node scripts/test-labs-content.js [certId] # runs every task's cli and grades the result
node scripts/test-lab.js                   # engine smoke test (run it after engine changes)
```

## Lab file

```jsonc
{
  "id": "az104-lab-01",              // = <certId>-<file name>
  "cert": "az104",
  "title": "Lab 1: …",
  "level": "Beginner",               // Beginner | Intermediate | Advanced
  "durationMin": 45,                 // 30–60
  "description": "markdown",         // scenario + existing environment, shown before the lab starts
  "tenant": "contoso.onmicrosoft.com", // optional: Entra tenant domain (default contoso.onmicrosoft.com)
  "tenantName": "Contoso",           // optional
  "subscriptionName": "…",           // optional (default "Azure Lab Subscription")
  "initialState": { … },             // pre-existing environment, see below
  "tasks": [ Task ]                  // 5–8 tasks that build on each other
}
```

The subscription ID is always `8f3c2a10-4b7e-4d2a-9c61-5a0e7d9b1c42`. Use it when a command needs a
full ARM ID (for example `--scopes` or an `az rest` URL).

### Task

```jsonc
{
  "id": "t1",
  "title": "Create the spoke virtual network",
  "text": "markdown in exam style: 'You need to …', with the exact names, regions and ranges to use",
  "checks": [ Check ],               // every check needs a human-readable "label"
  "solution": "markdown: numbered portal steps + the equivalent az CLI commands",
  "cli": [ "az …", "az …" ]          // commands that solve the task IN THE SIMULATOR, run in order
}
```

`scripts/test-labs-content.js` requires that (a) `validateLab` reports no errors, (b) no task
passes in the fresh environment, (c) the `cli` commands of all tasks, run in order on one
environment, return no error and each task passes right after its own commands, and (d) every task
passes at the end.

## initialState

The engine's `initialEnv(lab)` reads this shape:

```jsonc
{
  "resourceGroups": [ { "name": "rg-x", "location": "westeurope", "tags": {} } ],
  "resources": [
    { "type": "vnet", "name": "vnet-hub", "resourceGroup": "rg-x", "location": "norwayeast", "tags": {},
      "props": { "addressSpace": ["10.10.0.0/16"], "subnets": [ { "name": "snet-a", "prefix": "10.10.1.0/24" } ] } }
  ],
  "users":  [ { "upn": "a@contoso.onmicrosoft.com", "displayName": "A", "department": "", "jobTitle": "",
                "usageLocation": "", "accountEnabled": true, "userType": "Member" } ],   // userType "Guest" for guests
  "groups": [ { "name": "G", "type": "Security", "membership": "Assigned", "members": ["a@…"], "rule": "" } ],
  "roleAssignments":   [ { "principal": "G", "role": "Reader", "scope": "rg:rg-x" } ],
  "locks":             [ { "name": "l1", "level": "CanNotDelete", "scope": "rg:rg-x" } ],
  "policyAssignments": [ { "name": "p1", "policy": "allowed-locations", "scope": "rg:rg-x",
                           "params": { "listOfAllowedLocations": ["westeurope"] } } ],
  "managementGroups":  []
}
```

- `type` is a key of `LabEngine.TYPES`: storageAccount, vnet, nsg, publicIp, routeTable, natGateway,
  loadBalancer, bastion, privateDnsZone, dnsZone, vm, availabilitySet, vmss, appServicePlan, webApp,
  containerInstance, containerRegistry, containerAppEnv, containerApp, keyVault,
  userAssignedIdentity, logAnalytics, actionGroup, metricAlert, alertProcessingRule, recoveryVault,
  backupVault, sqlServer, sqlDatabase, cosmosAccount, frontDoor, trafficManager, budget.
- `props` uses the field keys (`k`) of that type. Missing fields get their `def`. Child
  collections (for example `subnets`, `rules`, `containers`, `dataDisks`, `policies`) are arrays of
  objects keyed by the child fields; missing child fields also get defaults (for example a subnet's
  `privateSubnet` defaults to `true`, because new VNets have private subnets since 31 Mar 2026).
  Set `"privateSubnet": false` for subnets of older VNets.
- Initial resources are **not** validated. Keep them consistent: same region as their VNet, and
  existing refs such as `vnet`/`subnet`. For a VM also set `nic` and `privateIp`.
- Global types (privateDnsZone, dnsZone, actionGroup, metricAlert, alertProcessingRule, frontDoor,
  trafficManager, budget) have location `global`.

### Scope notation

Used for role assignments, locks, policy assignments and checks:
`sub` | `rg:<rg>` | `res:<type>:<rg>:<name>` (for example `res:storageAccount:rg-x:st01`) | `mg:<name>`.

## Checks DSL

A check selects items from a collection, filters them with `where`, and then tests the count.

```jsonc
{ "label": "…", "resource": "<type>", "where": { … } }               // resources of one type
{ "label": "…", "collection": "resourceGroups" | "users" | "groups" | "roleAssignments"
                              | "locks" | "policyAssignments", "where": { … } }
{ "label": "…", "collection": "groupMembers", "group": "G", "where": { "member": "a@…" } }
{ "label": "…", "collection": "effectiveRole", "principal": "a@…", "scope": "rg:rg-x",
  "where": { "role": "Reader" } }   // includes inherited scopes and group membership
```

Result:

- default: passes if **at least one** item matches;
- `"absent": true`: passes if **no** item matches;
- `"count": <n | condition>`: tests the number of matches, for example `{ "$gte": 2 }`.

Item shapes:

- resource: `{ type, name, resourceGroup, location, tags, props }`;
- resourceGroup: `{ name, location, tags }`;
- user: `{ upn, displayName, department, jobTitle, usageLocation, accountEnabled, userType }`;
- group: `{ name, type, membership: Assigned|Dynamic User|Dynamic Device, rule, members[] }`;
- roleAssignment: `{ principal, principalType, role, scope, scopeName }` (principal = UPN, group
  name or identity name);
- lock: `{ name, level: CanNotDelete|ReadOnly, scope }`;
- policyAssignment: `{ name, policy (simulator id, e.g. require-tag), scope, params, enforcement: Default|Disabled }`.

### where

`where` is an object of `path: condition`, and all entries must match. Paths are dotted and
case-insensitive (`props.subnets`, `tags.CostCenter`, `params.tagName`). Arrays can only be
indexed with numbers, so use `$some` to search them. `"$or": [where, where]` is allowed at any
`where` level.

A plain value is an equality test: strings are compared case-insensitively, numbers numerically.
`true`/`false` compare booleans (`false` also matches an empty or missing value). `null` matches
missing, null or empty. A plain array means the same set, in any order.

Operators (combine several in one object, and all must hold):

| Operator | Meaning |
|---|---|
| `$eq`, `$ne` | equal / not equal |
| `$in`, `$nin` | value is / is not one of the list |
| `$gt`, `$gte`, `$lt`, `$lte` | numeric comparison |
| `$exists` | `true`: non-empty; `false`: missing or empty |
| `$contains` | array contains the value, or the string contains the substring |
| `$containsAll` | array contains all listed values |
| `$sameSet` | array has exactly these values (any order) |
| `$len` | array length matches the condition |
| `$regex` | case-insensitive regular expression on the string |
| `$some` / `$none` / `$all` | some / no / every array element matches a nested `where` |
| `$cidr` | the CIDR equals this network (e.g. `10.0.1.0/24`) |
| `$within` | the CIDR lies inside this range |

Example:

```json
{ "label": "snet-web uses natgw-spoke and is still private", "resource": "vnet",
  "where": { "name": "vnet-spoke-app",
             "props.subnets": { "$some": { "name": "snet-web", "natGateway": "natgw-spoke", "privateSubnet": true } } } }
```

### Writing robust checks

- Check only what the task text specifies, and accept every valid way to reach the goal. Use `$in`
  for equivalent SKUs or tiers, `$gte` for "at least" values, `$some` instead of indexes, and
  `$cidr` for address ranges.
- Do not check names the task leaves to the candidate (for example peering or NSG rule names).
- Values that a later task changes (for example a plan SKU scaled up afterwards) must not be checked
  in the earlier task.
- Use `absent` checks to catch over-permissive solutions (Owner instead of Reader, SSH open to
  `Internet`, guests in a dynamic group). They pass in the initial state, so pair them with at least
  one positive check.
- Ref fields store the referenced resource name (for example `props.vnet`, a subnet's `nsg` or
  `routeTable`, `props.actionGroup`).
- `validateLab` rejects `props.<x>` paths that are not a field or child of the type.

## Simulator facts that matter for authors

- **Policies** (`LabEngine.POLICIES`) are enforced on create and update: deny effects block, and
  modify effects add tags. `assignPolicy` accepts the simulator id, the display name or, for
  *Allowed locations* and *Require a tag on resources*, the built-in definition GUID.
- **Locks**: `CanNotDelete` blocks deletes; `ReadOnly` blocks every change. Locks are inherited.
- **Validation follows the platform**: subnets must lie inside the address space and must not
  overlap; peered VNets must not overlap; an NSG/route table must be in the VNet's region; Bastion
  needs `AzureBastionSubnet` /26 and a Standard public IP (Developer tier: neither); slots need
  Standard or higher; Trusted launch VMs need an *Enhanced* backup policy; the vault must be in the
  VM's region; Cross Region Restore needs GeoRedundant; Basic public IPs and load balancers are
  retired.
- **Dynamic groups** recalculate when users change. The rule syntax is a subset of Entra ID rules
  (`-eq -ne -startsWith -contains -match -in`, `-and -or -not`, `user.<attribute>`).
- **CLI**: `help` lists the supported commands (`cliCommands()`). `$( … )` substitution and
  pipes are not supported. Group principals may be given by name in `az role assignment create`.
  `az rest` supports Microsoft Graph `PATCH/GET /users/{upn}`, `POST /users`, `POST /groups`
  (dynamic groups through `groupTypes: ["DynamicMembership"]` + `membershipRule`),
  `PATCH /groups/{name}`, and ARM `PUT …/providers/Microsoft.Consumption/budgets/{name}` (with
  notifications). Use the JSON body inside single quotes.
