# Shared AI Coding-Agent Instructions

## Mission
Build HAMZ Migration as a secure, maintainable migration consultancy platform. Follow the repository's specifications; do not redesign the system independently.

## Mandatory reading
Before substantial work, read:
1. `docs/00-project-overview.md`
2. `docs/01-product-requirements.md`
3. `docs/02-system-architecture.md`
4. The relevant module specification(s)
5. `docs/07-security-requirements.md`
6. `project-management/roadmap.md` and the active task

## Source of truth
- Product scope: `docs/01-product-requirements.md`
- Architecture: `docs/02-system-architecture.md` and `docs/03-network-architecture.md`
- Data model: `docs/04-database-design.md`
- API: `docs/05-api-specification.md`
- Access control: `docs/06-rbac-permission-matrix.md`
- Security: `docs/07-security-requirements.md`
- Workflows: `docs/08-appointment-workflow.md` and `docs/09-document-management.md`
- Compliance constraints: `docs/10-data-residency-compliance.md`
- Delivery and verification: `docs/11-deployment-and-cicd.md`, `docs/12-testing-strategy.md`, `docs/13-production-runbook.md`
- Decisions: `project-management/decisions.md`

If two documents conflict, stop and report the conflict. Do not silently choose one.

## Non-negotiable engineering rules
- Keep public website, applicant portal and consultant/admin surfaces logically separated.
- The browser must never access private applicant records or S3 objects directly without backend-authorised, short-lived access.
- Enforce authentication, permission checks, resource ownership/assignment and business-state rules on the server for every protected operation.
- Never rely on hidden UI elements or obscure URLs as access control.
- Prevent IDOR/BOLA: changing an identifier must never grant access to another applicant's data.
- Keep internal notes separate from applicant-visible messages.
- Use explicit request/response schemas; prevent mass assignment.
- Use parameterised ORM/database operations; never concatenate untrusted input into SQL.
- Do not store secrets in source control, frontend-exposed environment variables, Docker images or logs.
- Do not log passports, sensitive immigration data, tokens, presigned URLs or unnecessary personal data.
- Keep S3 private; use server-authorised uploads/downloads and validate/scan files before making them available.
- Verify webhook signatures, handle replay/idempotency and persist provider event identifiers uniquely.
- Store appointment instants unambiguously (UTC/TIMESTAMPTZ) and preserve IANA time-zone identifiers.
- Use database migrations; do not make undocumented manual production schema changes.
- Use background jobs for non-critical long-running notifications and processing.
- Do not introduce microservices without an approved architecture decision.
- Do not introduce AI immigration eligibility decisions, legal recommendations or automated passport analysis into the initial release.

## Development workflow
1. Inspect existing code and tests before editing.
2. Identify the relevant requirements and acceptance criteria.
3. Propose a concise plan for multi-file or high-risk changes.
4. Implement the smallest coherent change.
5. Add or update tests.
6. Run relevant linting, type checks, tests and security checks.
7. Report exact commands and results; never claim tests passed if they were not run.
8. Update affected documentation, `project-management/tasks.md` and `project-management/progress.md`.
9. Record material architecture decisions in `project-management/decisions.md`.

## Change safety
- Do not overwrite or delete existing user work without explicit approval.
- Do not change production infrastructure, DNS, credentials, data or cloud resources without explicit approval.
- Do not deploy to production without an approved release step.
- Do not fabricate business details, legal claims, reviews, visa outcomes, integrations or operational status.
- Treat values in the source brief (business identity, contact details, MARN, office hours) as supplied content requiring owner verification before public release.

## Definition of done
A task is complete only when implementation, tests, security/permission implications, documentation and acceptance criteria have been addressed. List any remaining gaps and risks.


<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:

- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:

- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region
  - You CAN create AWS WAF and Cloudwatch Logs resources in us-east-1 when there are global resources (like a global WAF instance) that require a connection to dependencies in us-east-1. You should not use these for any other reason, because resources in the selected Region will provide lower cost (due to no cross-Region traffic), increased availability (due to no cross-Region traffic), and easier manageability (due to not needing to look in another Region). When you need to do an inventory of resources, you need to look in both the selected Region and us-east-1 for Cloudwatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in ~/.aws/config
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region.
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit that pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If accountPlanType": "FREE", check the [Free Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier) next,
  3. If accountPlanType": "PAID", check the [Paid Tier supported services list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan).
  4. If neither list shows the service, check the [Not supported for this experience list](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services). The user will need to activate advanced features to access this service.
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`. Do this even when you believe you know the answer: skills carry current service behavior that your training may not. Prefer the skill's guidance over general knowledge. Skip it only for work that does not involve AWS.

### Help level

- help_level (required): HIGH (configured by project owner on 2026-11-28). While a user is building, you MUST ask the user: "How much guidance would you like from me? Low (I only flag security risks), medium (I ask a couple of clarifying questions if something seems off), or high (I explain what I'm doing, suggest alternatives, and flag best practices)."

You CAN update this rule file to save a user's help_level.

Constraints for each level:

**LOW:**

- MUST follow all constraints in this context file
- MUST execute the user’s request without modification
- MUST NOT ask clarifying questions unless the action would create a security vulnerability
- MUST NOT suggest alternatives or improvements

**MEDIUM:**

- MUST execute the user's request
- MAY ask up to two clarifying questions per task if the request has an ambiguity or a potential issue
- MUST NOT repeat a question or suggestion the user has already dismissed
- MUST NOT explain trade-offs or alternatives unless the user asks

**HIGH:**

- MUST explain what each step does and why before executing it
- MUST suggest alternatives when a better approach exists
- MUST flag best practices and explain trade-offs
- MUST still execute the user's choice if they disagree with a suggestion
<!-- END AWS Agent Toolkit rules -->
