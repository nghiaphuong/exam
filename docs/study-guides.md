# PL-300, AZ-104, AZ-305: current official facts (checked 2026-12-06)

Primary sources fetched on 2026-12-06 (all three study guides show `updated_at: 2026-11-30`):
- https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/pl-300
- https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-104
- https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-305
- https://learn.microsoft.com/en-us/credentials/support/exam-duration-exam-experience (updated 2026-12-01)
- Certification pages: data-analyst-associate (PL-300), azure-administrator (AZ-104), azure-solutions-architect + exams/az-305

Legend: **[V]** = verified on Microsoft Learn in this session. **[S]** = from search results / secondary sources, or official pages that disagree with each other. **[K]** = from background knowledge, not re-checked in this session.

---

## 0. Facts common to all three exams [V]

| Item | Value |
|---|---|
| Passing score | 700 (scale 1–1000) on all three study guides |
| Typical number of questions | "Most Microsoft Certification exams typically contain between 40-60 questions; however, the number can vary" |
| Exam duration table | Fundamentals 45 min (seat 65). **Associate/expert role-based without labs: 100 min (seat 120).** Associate/expert role-based that may contain labs: 120 min (seat 140). MOS 50 min (seat 60). |
| Labs | Microsoft does **not** publish which exams have labs ("labs can be removed at any time due to Azure outages, bandwidth issues"). The time you're given at registration tells you which category applies. |
| Breaks | 5 minutes are built into exam time for breaks, and questions were removed to make room. The clock keeps running during a break. **After a break you cannot go back to questions you saw before it.** No breaks in the middle of a lab or inside a problem-solution ("Does the solution meet the goal?") set. Breaks are allowed during case studies, but you lose access to earlier questions. |
| Microsoft Learn access in exam | Available on role-based exams (associate/expert), in a split screen. All of learn.microsoft.com except Q&A, Practice Assessments and your profile. No extra time is added. |
| Question types | Microsoft says it does "not identify specific exam formats or question types before the exam". The exam sandbox (https://aka.ms/examdemo) and the experience page show samples of: **Active screen, Build list, Case studies, Drag and drop, Hot area, Multiple choice, Labs**, plus the UI features **Mark review, Review screen, Navigation and timer**. The break rules also describe **problem-solution question sets** (the "repeated scenario / Yes-No" series). The phrase "repeated answer choices" does **not** appear on the current page. It is an older name; treat it as **[K]**. |
| Labs MFA | Labs that use admin portals now require MFA through a built-in "Contoso Authenticator App" (QR scan to OTP). |
| Localization | English is updated first. Localized versions follow about 8 weeks later. If your language isn't offered you can request +30 min. |
| GA vs preview | "Most questions cover features that are general availability (GA). The exam may contain questions on Preview features if those features are commonly used." |
| Renewal | Certifications expire every 12 months. You renew with a free online assessment on Learn. |
| Practice assessments | A new Practice Assessment is on **AI Skills Navigator** (aka.ms/PL300-PA, aka.ms/AZ104-PA, aka.ms/AZ305-PA). The legacy Learn practice assessments "are no longer being updated". |
| Retakes | You can retake 24 h after the first attempt. Later waits vary (retake policy page). |
| Languages (all three) | English, Japanese, Chinese (Simplified), Korean, German, French, Spanish, Portuguese (Brazil), Chinese (Traditional), Italian |

---

## 1. PL-300: Microsoft Power BI Data Analyst

### 1.1 Status [V]
- **Active.** The certification page shows no retirement notice. Certification "Last Updated 04/20/2026".
- I found no retirement or replacement announcement in Microsoft sources or search results. One caveat: I couldn't load Microsoft's retired-exams page (404), so this rests on the cert page plus search **[S]**.
- **Duration: 100 minutes** ("You will have 100 minutes to complete this assessment"). Proctored. "You may have interactive components to complete as part of this exam."
- **Skills outline current as of April 20, 2026.**

### 1.2 Change log (prior to Apr 20 2026 → as of Apr 20 2026) [V]
| Skill area | Change |
|---|---|
| Audience profile | No change |
| **Prepare the data** | No change |
| Get or connect to data | Minor |
| **Visualize and analyze the data** | No change |
| Enhance reports for usability and storytelling | Minor |
| **Manage and secure Power BI** | No change |
| Create and manage workspaces and assets | Minor |

The table doesn't say which bullets changed. My unverified guess is that "Choose between DirectLake, DirectQuery, and Import" was the Get-data change, with the personalization and auto page refresh bullets and the dashboards / distribution bullets as the others. The guide's intro says "We have included two versions of the Skills Measured objectives", but only the April 20, 2026 version is on the page now.

### 1.3 Audience profile (summary) [V]
The candidate delivers actionable insights from data with domain expertise, provides business value through visualizations, and enables self-service analytics. They work with business stakeholders, analytics engineers and data engineers, and use Power BI to prepare, model, visualize/analyze, and manage/secure. They should be proficient in Power Query and DAX.

### 1.4 Skills measured as of April 20, 2026 (verbatim) [V]

**Skills at a glance**
- Prepare the data (25–30%)
- Model the data (25–30%)
- Visualize and analyze the data (25–30%)
- Manage and secure Power BI (15–20%)

#### Prepare the data (25–30%)
**Get or connect to data**
- Identify and connect to data sources or a shared semantic model
- Change data source settings, including credentials and privacy levels
- Choose between DirectLake, DirectQuery, and Import
- Create and modify parameters

**Profile and clean the data**
- Evaluate data, including data statistics and column properties
- Resolve inconsistencies, unexpected or null values, and data quality issues
- Resolve data import errors

**Transform and load the data**
- Select appropriate column data types
- Create and transform columns
- Group and aggregate rows
- Pivot, unpivot, and transpose data
- Convert semi-structured data to a table
- Create fact tables and dimension tables
- Identify when to use reference or duplicate queries and the resulting impact
- Merge and append queries
- Identify and create appropriate keys for relationships
- Configure data loading for queries

#### Model the data (25–30%)
**Design and implement a data model**
- Configure table and column properties
- Implement role-playing dimensions
- Define a relationship's cardinality and cross-filter direction
- Create a common date table
- Identify use cases for calculated columns and calculated tables

**Create model calculations by using DAX**
- Create single aggregation measures
- Use the CALCULATE function
- Implement time intelligence measures
- Use basic statistical functions
- Create semi-additive measures
- Create a measure by using quick measures
- Create calculated tables or columns
- Create calculation groups

**Optimize model performance**
- Improve performance by identifying and removing unnecessary rows and columns
- Identify poorly performing measures, relationships, and visuals by using Performance Analyzer and DAX query view
- Improve performance by reducing granularity

#### Visualize and analyze the data (25–30%)
**Create reports**
- Select an appropriate visual
- Format and configure visuals
- Create a narrative visual with Copilot
- Apply and customize a theme
- Apply conditional formatting
- Apply slicing and filtering
- Use Copilot to create a new report page
- Use Copilot to suggest content for a new report page
- Configure the report page
- Choose when to use a paginated report
- Create visual calculations by using DAX

**Enhance reports for usability and storytelling**
- Configure bookmarks
- Create custom tooltips
- Edit and configure interactions between visuals
- Configure navigation for a report
- Apply sorting to visuals
- Configure sync slicers
- Group and layer visuals by using the Selection pane
- Configure drillthrough navigation, including pages, filters, and buttons
- Configure export settings
- Design reports for mobile devices
- Enable personalization in a report, including personalized visuals
- Design and configure Power BI reports for accessibility
- Configure automatic page refresh

**Identify patterns and trends**
- Use the Analyze feature in Power BI
- Use grouping, binning, and clustering
- Use AI visuals
- Use reference lines, error bars, and forecasting
- Detect outliers and anomalies
- Use Copilot to summarize the underlying semantic model

#### Manage and secure Power BI (15–20%)
**Create and manage workspaces and assets**
- Create and configure a workspace
- Configure and update an app
- Publish, import, or update items in a workspace
- Create dashboards
- Choose a distribution method
- Configure subscriptions and data alerts
- Promote or certify Power BI content
- Identify when a gateway is required
- Configure a semantic model scheduled refresh

**Secure and govern Power BI items**
- Assign workspace roles
- Configure item-level access
- Configure access to semantic models
- Implement row-level security roles
- Configure row-level security group membership
- Apply sensitivity labels

### 1.5 Exam format summary
- 100 min, roughly 40–60 questions, pass at 700. "Interactive components" may appear. Case studies are possible (Microsoft won't confirm types per exam). Expect multiple choice, drag and drop / build list, hot area, active screen, case study, and problem-solution (Yes/No) sets.
- Labs: Microsoft doesn't list them per exam. The 100-min duration matches the "without labs" category **[V for duration; inference for labs]**.

### 1.6 Power BI / Fabric terminology and deprecations to get right (late 2026)
| Topic | Fact | Source |
|---|---|---|
| "Dataset" → **"semantic model"** | Renamed Nov 2023. The current exam uses "semantic model" throughout. Don't write "dataset" except for historical context. | [V] study guide wording; [K] date |
| **Direct Lake** | Now in the outline as a storage-mode choice: "Choose between DirectLake, DirectQuery, and Import". The product docs name is "Direct Lake". It reads Delta tables in OneLake (Fabric lakehouse/warehouse) without import refresh. It needs Fabric capacity. | [V] outline; [K] details |
| **Default semantic models in Fabric (sunset)** | Since **Sept 5, 2025**, creating a Warehouse, Lakehouse, SQL database or Mirrored DB **no longer auto-creates a default semantic model**. Existing default models were decoupled into regular semantic models (late Oct–Nov 2025). New models on a warehouse or SQL analytics endpoint default to Direct Lake. So don't write questions that assume a default semantic model exists. | [S] Fabric blog + Learn "semantic models" page (search) |
| **Datamarts (retired)** | Since June 1, 2025, creating a datamart redirects to Fabric Warehouse. Datamarts were removed from workspaces in late 2025. Sources disagree on the exact date (Oct 1 / first week of Nov 2025), and data retrieval was offered until Dec 31, 2025. **Don't use datamarts as a correct answer.** | [S] |
| **Q&A (retiring Dec 2026)** | Deprecation announced Dec 2025 (Message Center MC1218421). **Q&A experiences and Q&A Setup (synonyms, linguistic schema, teach Q&A) are to be fully retired from Desktop and Service in December 2026.** After that, new Q&A visuals can't be created and existing ones stop working. Replacement: **Copilot** (report Copilot, standalone Copilot, Copilot in mobile). The Q&A visual is no longer in the PL-300 outline. Avoid it, or treat it as legacy. | [S] (the Microsoft blog returned 403; content came from search snippets of the blog and MC entry) |
| **Copilot** | Four Copilot bullets in the outline: narrative visual with Copilot, create a new report page, suggest content for a new page, summarize the semantic model. Copilot needs paid Fabric capacity (F2+; earlier F64/P1 requirement relaxed) or (newer) Fabric/Copilot licensing. Check licensing specifics before writing licensing questions. | [V] outline; [K] licensing |
| Smart narrative → **Narrative visual (with Copilot)** | The outline says "Create a narrative visual with Copilot". The March 2026 feature summary mentions an "AI Narrative visual" with auto-refresh. I found no retirement notice for the narrative visual. | [V] outline; [S] |
| **Visual calculations** | In the outline ("Create visual calculations by using DAX"). | [V] |
| **DAX query view** | In the outline for performance troubleshooting, alongside Performance Analyzer. TMDL view also exists in Desktop but isn't named in the outline. | [V] / [K] |
| **Calculation groups** | In the outline. They can be authored in Desktop (Model view) without Tabular Editor. | [V] / [K] |
| **Map / Filled map (Bing) → Azure Maps visual** | Microsoft's conversion guide pushes the Azure Maps visual, and reports prompt "Upgrade maps". Community reports say new Bing map visuals can no longer be created. I found no official hard removal date. Prefer Azure Maps in new questions. | [S] |
| **Power BI Premium P SKUs → Fabric F SKUs** | P SKUs are being phased out at agreement renewal (renewals after Jan 1, 2025 move to F SKU). Pro and PPU are unaffected. Use "Fabric capacity" or "F SKU" in capacity questions. | [S] |
| **PBIR report format** | Power BI Desktop began defaulting to PBIR (enhanced report format) with the March 2026 release. GA was planned for Q3 2026, but I couldn't confirm GA. Not in the outline. | [S] |
| Dashboards / apps | Still in scope ("Create dashboards", "Configure and update an app"). Org apps with multiple audiences exist [K]. | [V] |
| Gateway / refresh | Still in scope ("Identify when a gateway is required", "Configure a semantic model scheduled refresh"). | [V] |
| Real-time streaming datasets | Microsoft announced retirement of real-time streaming semantic models in favor of Fabric Real-Time Intelligence. Not in the outline, so avoid. | [K] not verified |

---

## 2. AZ-104: Microsoft Azure Administrator

### 2.1 Status [V]
- **Active.** No retirement notice on the cert page ("Last Updated 04/17/2026"). Search results agree it's not on the retirement list. It is still the prerequisite for Azure Solutions Architect Expert.
- **Duration: 100 minutes** (cert page). Proctored. "You may have interactive components to complete as part of this exam."
- **Skills outline current as of April 17, 2026.**

### 2.2 Change log (prior to Apr 17 2026 → as of Apr 17 2026) [V]
| Skill area | Change |
|---|---|
| Audience profile | Minor |
| **Implement and manage storage** | No change |
| Configure Azure Files and Azure Blob Storage | Minor |
| **Deploy and manage Azure compute resources** | No change |
| Create and configure virtual machines | Minor |
| Provision and manage containers in the Azure portal | Minor |
| **Implement and manage virtual networking** | No change |
| Configure and manage virtual networks in Azure | Minor |
| **Monitor and maintain Azure resources** | No change |
| Monitor resources in Azure | Minor |

Functional-group weights didn't change. The table doesn't list the exact bullet edits.

### 2.3 Audience profile (summary) [V]
The candidate has subject matter expertise in implementing, managing and monitoring an organization's Azure environment: VNets, storage, compute, identity, security, governance. They are familiar with OS, networking, servers and virtualization, and have experience with PowerShell, Azure CLI, the Azure portal, ARM templates or Bicep files, and Microsoft Entra ID.

### 2.4 Skills measured as of April 17, 2026 (verbatim) [V]

**Skills at a glance**
- Manage Azure identities and governance (20–25%)
- Implement and manage storage (15–20%)
- Deploy and manage Azure compute resources (20–25%)
- Implement and manage virtual networking (15–20%)
- Monitor and maintain Azure resources (10–15%)

#### Manage Azure identities and governance (20–25%)
**Manage Microsoft Entra users and groups**
- Create users and groups
- Manage user and group properties
- Manage licenses in Microsoft Entra ID
- Manage external users
- Configure self-service password reset (SSPR)

**Manage access to Azure resources**
- Manage built-in Azure roles
- Assign roles at different scopes
- Interpret access assignments

**Manage Azure subscriptions and governance**
- Implement and manage Azure Policy
- Configure resource locks
- Apply and manage tags on resources
- Manage resource groups
- Manage subscriptions
- Manage costs by using alerts, budgets, and Azure Advisor recommendations
- Configure management groups

#### Implement and manage storage (15–20%)
**Configure access to storage**
- Configure Azure Storage firewalls and virtual networks
- Create and use shared access signature (SAS) tokens
- Configure stored access policies
- Manage access keys
- Configure identity-based access for Azure Files

**Configure and manage storage accounts**
- Create and configure storage accounts
- Configure Azure Storage redundancy
- Configure object replication
- Configure storage account encryption
- Manage data by using Azure Storage Explorer and AzCopy

**Configure Azure Files and Azure Blob Storage**
- Create and configure a file share in Azure Files
- Create and configure a container in Azure Blob Storage
- Configure storage tiers
- Configure soft delete for blobs and containers
- Configure snapshots and soft delete for Azure Files
- Configure blob lifecycle management
- Configure blob versioning

#### Deploy and manage Azure compute resources (20–25%)
**Automate deployment of resources by using Azure Resource Manager (ARM) templates or Bicep files**
- Interpret an Azure Resource Manager template or a Bicep file
- Modify an existing Azure Resource Manager template
- Modify an existing Bicep file
- Deploy resources by using an Azure Resource Manager template or a Bicep file
- Export a deployment as an Azure Resource Manager template or convert an Azure Resource Manager template to a Bicep file

**Create and configure virtual machines**
- Create a virtual machine
- Configure encryption at host for Azure virtual machines
- Move a virtual machine to another resource group, subscription, or region
- Manage virtual machine sizes
- Manage virtual machine disks
- Deploy virtual machines to availability zones and availability sets
- Deploy and configure an Azure Virtual Machine Scale Sets

**Provision and manage containers in the Azure portal**
- Create and manage an Azure Container Registry
- Provision a container by using Azure Container Instances
- Provision a container by using Azure Container Apps
- Manage sizing and scaling for containers, including Azure Container Instances and Azure Container Apps

**Create and configure Azure App Service**
- Provision an App Service plan
- Configure scaling for an App Service plan
- Create an App Service
- Configure certificates and Transport Layer Security (TLS) for an App Service
- Map an existing custom DNS name to an App Service
- Configure backup for an App Service
- Configure networking settings for an App Service
- Configure deployment slots for an App Service

#### Implement and manage virtual networking (15–20%)
**Configure and manage virtual networks in Azure**
- Create and configure virtual networks and subnets
- Create and configure virtual network peering
- Configure public IP addresses
- Configure user-defined routes
- Troubleshoot network connectivity

**Configure secure access to virtual networks**
- Create and configure network security groups (NSGs) and application security groups
- Evaluate effective security rules in NSGs
- Implement Azure Bastion
- Configure service endpoints for Azure platform as a service (PaaS)
- Configure private endpoints for Azure PaaS

**Configure name resolution and load balancing**
- Configure Azure DNS
- Configure an internal or public load balancer
- Troubleshoot load balancing

#### Monitor and maintain Azure resources (10–15%)
**Monitor resources in Azure**
- Interpret metrics in Azure Monitor
- Configure log settings in Azure Monitor
- Query and analyze logs in Azure Monitor
- Set up alert rules, action groups, and alert processing rules in Azure Monitor
- Configure and interpret monitoring of virtual machines, storage accounts, and networks by using Azure Monitor Insights
- Use Azure Network Watcher and Connection monitor

**Implement backup and recovery**
- Create a Recovery Services vault
- Create an Azure Backup vault
- Create and configure a backup policy
- Perform backup and restore operations by using Azure Backup
- Configure Azure Site Recovery for Azure resources
- Perform a failover to a secondary region by using Site Recovery
- Configure and interpret reports and alerts for backups

### 2.5 Exam format summary
- 100 min, roughly 40–60 questions, pass at 700. "Interactive components" may appear. Labs aren't confirmed: the 100-min duration fits the "without labs" category, but Microsoft won't list lab exams. Case studies are possible. Types: multiple choice, drag and drop, build list, hot area, active screen, case study, problem-solution (Yes/No) series, possibly labs.

---

## 3. AZ-305: Designing Microsoft Azure Infrastructure Solutions

### 3.1 Status [V]
- **Active.** The exam page shows "Retirement date: none". The cert page carries an "Important" note: "The English language version of this certification was updated on April 17, 2026."
- **Prerequisite:** to earn Azure Solutions Architect Expert you must hold **Microsoft Certified: Azure Administrator Associate (AZ-104)**. AZ-305 is the only required exam.
- **Duration:** the AZ-305 pages fetched don't state minutes. By the official table, an expert exam without labs is **100 min (120 seat)**. Practice-exam authors usually use 100 min. **[Not directly verified for AZ-305; inferred from the duration table.]**
- Passing score 700 [V].

### 3.2 Change log (prior to Apr 17 2026 → as of Apr 17 2026) [V]
| Skill area | Change |
|---|---|
| Audience profile | Minor |

That is the only row. The functional groups, objectives and bullets didn't change. Page metadata `ms.date` is 2026-02-22 and the page was updated 2026-11-30.

### 3.3 Audience profile (summary) [V]
The candidate is an Azure solutions architect who designs cloud and hybrid solutions (compute, network, storage, monitoring, security). They advise stakeholders and translate requirements into designs aligned to the **Azure Well-Architected Framework** and **Cloud Adoption Framework for Azure**. They partner with developers, administrators, security engineers and data engineers. They need advanced IT ops knowledge (networking, virtualization, identity, security, BC/DR, data platforms, governance) plus experience with Azure administration, Azure development and DevOps.

### 3.4 Skills measured as of April 17, 2026 (verbatim) [V]

**Skills at a glance**
- Design identity, governance, and monitoring solutions (25–30%)
- Design data storage solutions (20–25%)
- Design business continuity solutions (15–20%)
- Design infrastructure solutions (30–35%)

#### Design identity, governance, and monitoring solutions (25–30%)
**Design solutions for logging and monitoring**
- Recommend a logging solution
- Recommend a solution for routing logs
- Recommend a monitoring solution

**Design authentication and authorization solutions**
- Recommend an authentication solution
- Recommend an identity management solution
- Recommend a solution for authorizing access to Azure resources
- Recommend a solution for authorizing access to on-premises resources
- Recommend a solution to manage secrets, certificates, and keys

**Design governance**
- Recommend a structure for management groups, subscriptions, and resource groups, and a strategy for resource tagging
- Recommend a solution for managing compliance
- Recommend a solution for identity governance

#### Design data storage solutions (20–25%)
**Design data storage solutions for relational data**
- Recommend a solution for storing relational data
- Recommend a database service tier and compute tier
- Recommend a solution for database scalability
- Recommend a solution for data protection

**Design data storage solutions for semi-structured and unstructured data**
- Recommend a solution for storing semi-structured data
- Recommend a solution for storing unstructured data
- Recommend a data storage solution to balance features, performance, and costs
- Recommend a data solution for protection and durability

**Design data integration**
- Recommend a solution for data integration
- Recommend a solution for data analysis

#### Design business continuity solutions (15–20%)
**Design solutions for backup and disaster recovery**
- Recommend a recovery solution for Azure and hybrid workloads that meets recovery objectives
- Recommend a backup and recovery solution for compute
- Recommend a backup and recovery solution for databases
- Recommend a backup and recovery solution for unstructured data

**Design for high availability**
- Recommend a high availability solution for compute
- Recommend a high availability solution for relational data
- Recommend a high availability solution for semi-structured and unstructured data

#### Design infrastructure solutions (30–35%)
**Design compute solutions**
- Specify components of a compute solution based on workload requirements
- Recommend a virtual machine-based solution
- Recommend a container-based solution
- Recommend a serverless-based solution
- Recommend a compute solution for batch processing

**Design an application architecture**
- Recommend a messaging architecture
- Recommend an event-driven architecture
- Recommend a solution for API integration
- Recommend a caching solution for applications
- Recommend an application configuration management solution
- Recommend an automated deployment solution for applications

**Design migrations**
- Evaluate a migration solution that leverages the Microsoft Cloud Adoption Framework for Azure
- Evaluate on-premises servers, data, and applications for migration
- Recommend a solution for migrating workloads to infrastructure as a service (IaaS) and platform as a service (PaaS)
- Recommend a solution for migrating databases
- Recommend a solution for migrating unstructured data

**Design network solutions**
- Recommend a connectivity solution that connects Azure resources to the internet
- Recommend a connectivity solution that connects Azure resources to on-premises networks
- Recommend a solution to optimize network performance
- Recommend a solution to optimize network security
- Recommend a load-balancing and routing solution

### 3.5 Exam format summary
- About 100 min (inferred), roughly 40–60 questions, pass at 700. AZ-305 is a design exam, so case studies (multi-tab scenario plus several questions) and problem-solution (Yes/No) series are its typical pattern **[K]**. Other types: multiple choice, drag and drop / build list, hot area. Labs are unlikely for a design exam, but Microsoft doesn't confirm either way.

---

## 4. Azure renames, retirements and defaults to get right (AZ-104 / AZ-305, late 2026)

| Topic | What to write (as of Dec 2026) | Source |
|---|---|---|
| **Azure AD → Microsoft Entra ID** | Use "Microsoft Entra ID" (renamed July 2023). Related names: Microsoft Entra Connect (was Azure AD Connect), Microsoft Entra Cloud Sync, Entra Privileged Identity Management, Entra ID Governance, Entra External ID (B2B; External ID for customers replaces Azure AD B2C for new customers [K]). The study guides use "Microsoft Entra users and groups" and "Manage licenses in Microsoft Entra ID". | [V] outline wording; [K] rest |
| **Log Analytics agent (MMA/OMS) retired 31 Aug 2024** | Use **Azure Monitor Agent (AMA)** with **Data Collection Rules (DCRs)**. VM insights and Defender for Cloud use AMA. Don't offer MMA as correct. | [K] |
| Azure Automation Update Management retired 31 Aug 2024 | Use **Azure Update Manager**. | [K] |
| **Basic Load Balancer retired 30 Sep 2025** | No new Basic LBs since 31 Mar 2025. Existing ones are unsupported with no SLA. Use **Standard LB** (or Gateway LB). AKS dropped Basic LB support. | [S] Learn upgrade guidance (search) |
| **Basic SKU public IP retired 30 Sep 2025** | Use **Standard SKU public IP** (static, zone-redundant capable, secure by default: closed to inbound unless an NSG allows it). | [S] |
| **Default outbound access retired; new VNets get private subnets by default (31 Mar 2026)** | Subnets in VNets created after 31 Mar 2026 (newer API versions) have `defaultOutboundAccess = false`. VMs need **explicit outbound**: NAT Gateway (preferred), Standard LB outbound rules, a public IP on the NIC, or NVA/Firewall. Existing VNets are unchanged. Important for "VM can't reach internet" troubleshooting questions. | [S] |
| **Application Gateway v1 retired 28 Apr 2026** | Only **Standard_v2 / WAF_v2** are valid. Legacy WAF configuration (vs WAF policy) on v2 retires 15 Mar 2027. | [S] Learn v1-retirement + FAQ |
| **Azure Blueprints** | Deprecated. Retirement is now **31 Jan 2027**, with phased retirement starting 31 Jul 2026 (originally 11 Jul 2026). Replacements: **Deployment Stacks** (with deny settings) + **Template Specs**, Azure Policy, Bicep/ARM. Don't recommend Blueprints in new AZ-305 governance answers. | [S] Learn retirement FAQ |
| **Azure Cache for Redis → Azure Managed Redis** | Basic/Standard/Premium retire 30 Sep 2028. Enterprise / Enterprise Flash retire 31 Mar 2027. For new designs (AZ-305 "caching solution") prefer **Azure Managed Redis**. | [S] Learn retirement FAQ |
| **Mandatory MFA for Azure** | Phase 1 (Azure portal, Entra and Intune admin centers) enforced from 2024. **Phase 2 (Azure CLI, Azure PowerShell, ARM/REST, IaC tools) from 1 Oct 2025**, rolled out gradually; tenants could postpone (reportedly to 1 Jul 2026). Workload identities (managed identities, service principals) are not affected, so use them for automation. | [S] Learn page (search) |
| **Legacy MFA/SSPR policies → Authentication methods policy** | Since **30 Sep 2025** you can't manage authentication methods in the legacy MFA and SSPR policies. They are managed in the **Authentication methods policy**. SSPR settings (enablement scope, number of methods, registration) still live under Password reset [K]. | [S] Learn |
| **Azure Storage minimum TLS 1.2** | TLS 1.0/1.1 stopped being accepted on Azure Storage around **3 Feb 2026** (the date moved several times). | [S] |
| Unmanaged disks retired 30 Sep 2025 | Use managed disks only. | [K] not verified this session |
| Classic resources | Classic VMs (ASM) retired Sep 2023, classic storage accounts Aug 2024, Cloud Services (classic) Aug 2024. Don't use them. | [K] |
| Azure Database for MySQL **Single Server** (retired Sep 2024), PostgreSQL **Single Server** (retired Mar 2025) | Use **Flexible Server**. | [K] |
| App Service Environment v1/v2 retired Aug 2024 | ASE v3 only. | [K] |
| Availability sets | Still valid in AZ-104 ("Deploy virtual machines to availability zones and availability sets"), but AKS deprecated availability-set node pools after 30 Sep 2025. Zones and VMSS Flexible orchestration are the recommended path. | [V] outline; [S] AKS |
| Container Apps | Explicitly in AZ-104 alongside ACI and ACR. | [V] |
| Azure Backup vault vs Recovery Services vault | Both are in AZ-104. Backup vault covers newer workloads (Azure Disks, Blobs, PostgreSQL, AKS etc.). RSV covers VMs, SQL in VM, Azure Files, MARS. | [V] outline; [K] split |
| Encryption at host | Explicitly in AZ-104. Azure Disk Encryption (ADE) is being retired (announced retirement 15 Sep 2028 [K]), and encryption at host is the recommended replacement. | [V] outline; [K] ADE date |
| Defender / Sentinel names | Microsoft Defender for Cloud (not Azure Security Center/Azure Defender), Microsoft Sentinel (not Azure Sentinel). | [K] |
| Cost Management | "Manage costs by using alerts, budgets, and Azure Advisor recommendations". | [V] |
| CAF / WAF | AZ-305 audience explicitly references the Azure Well-Architected Framework and Cloud Adoption Framework. | [V] |

---

## 5. Things I could not verify

1. **AZ-305 exam duration in minutes.** The exam and cert pages fetched don't state it. 100 min comes from the official duration table (expert, no labs).
2. **Exactly which bullets changed** in the April 2026 updates. The change logs only say "Minor" per sub-skill. For AZ-305 only the audience profile changed.
3. **Microsoft's retired/retiring exams list** (URL returned 404). Active status rests on the cert/exam pages (no retirement notice; AZ-305 shows "Retirement date: none") plus search results.
4. **Power BI Q&A retirement**: the official blog and community mirror returned HTTP 403, so the "December 2026 full retirement" date comes from search snippets of the Microsoft blog and Message Center MC1218421.
5. **Datamart final removal date**: sources disagree (Oct 1 2025 vs first week of Nov 2025; retrieval until Dec 31 2025). Retired either way.
6. **Bing Map / Filled map removal date**: no official date found.
7. **PBIR GA status** and **Copilot licensing minimums** as of Dec 2026: not confirmed.
8. Items marked **[K]** weren't re-fetched this session.
9. "**Repeated answer choices**" is not named on the current question-types page. The current page lists Active screen, Build list, Case studies, Drag and drop, Hot area, Multiple choice, Labs, Mark review, Review screen, Navigation and timer, and problem-solution sets are referenced under breaks.
