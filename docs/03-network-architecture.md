# Network and AWS Infrastructure Architecture

## 1. Proposed AWS region
Primary region proposed by the source brief: `ap-southeast-2` (Sydney). This is a design choice pending business approval and a full data-location review.

## 2. Proposed VPC topology
- Public subnets: Application Load Balancer and NAT Gateway.
- Private application subnets: EC2 application instance(s), worker/scheduler.
- Private database subnets: RDS PostgreSQL and Redis.
- Private S3 access: S3 Gateway VPC Endpoint.

Use at least two Availability Zones for production load-balancer and database resilience where budget and service configuration permit.

## 3. Network controls
1. Only the load balancer accepts public application traffic.
2. Application instances should have no public IP addresses.
3. RDS is not publicly accessible.
4. Redis is not publicly accessible.
5. S3 Block Public Access remains enabled.
6. Disable public SSH; use AWS Systems Manager Session Manager.
7. Restrict security-group ingress to required sources and ports.
8. Use internal Docker networks for container-to-container traffic.
9. Application access to S3 should use an endpoint and least-privilege IAM.
10. Log and review relevant network flows.

Containers sharing a VPC are not automatically secure; security groups, routes, IAM, host controls and application authorisation all matter.

## 4. Edge and ingress
Proposed: Route 53/DNS, CloudFront, AWS WAF, AWS Shield Standard and an Application Load Balancer with ACM TLS. Nginx may provide internal routing if required. Do not add Caddy without a clear requirement.

## 5. Compute and containers
Initial deployment recommendation: EC2 + Docker Compose. Separate Next.js, FastAPI, Nginx, worker/scheduler and Redis responsibilities. Use non-root containers, minimal capabilities, read-only filesystems where practical, resource limits, health checks, pinned images and image scanning.

RDS is managed outside Docker. S3 is used for production document storage.

## 6. Environments
At minimum: staging and production. Keep credentials, data and resources separated. Never deploy untested changes directly to production.

## 7. Infrastructure as Code
Terraform is recommended as the reproducible source of infrastructure configuration. AWS CLI is an operational tool, not the only infrastructure provisioning method.

## 8. Secrets and identity
Use AWS Secrets Manager for database credentials, signing secrets and third-party credentials. Prefer IAM roles for workloads and GitHub OIDC for CI/CD. Avoid long-lived AWS keys.

## 9. Open design work
Before provisioning, define CIDR ranges, subnet count, NAT strategy/cost, ALB listeners, security-group matrix, VPC endpoints, RDS sizing/HA, Redis deployment, backup region constraints, IAM roles and environment isolation. No CIDR or port plan is supplied; do not invent one as approved.

## 10. Phase 1 target VPC & edge topology diagram (proposed)
> Note: CIDR blocks and exact AZ counts remain **PROPOSED** pending Phase 2 network plan approval.

```mermaid
flowchart TB
    Internet["Internet Clients & Provider Webhooks"]
    Edge["Route 53 -> CloudFront + AWS WAF (Global / us-east-1 ACM)"]

    subgraph VPC["AWS VPC (ap-southeast-2 — Sydney)"]
        subgraph PubSub["Public Subnets (2 AZs)"]
            ALB["Application Load Balancer (ACM TLS)"]
            NAT["NAT / Outbound Strategy (Staging vs Prod — see docs/14)"]
        end

        subgraph AppSub["Private Application Subnets (2 AZs)"]
            EC2["EC2 + Docker Compose (Next.js, FastAPI, Nginx, Worker, Redis)"]
            SSM["SSM Session Manager (No Public SSH)"]
        end

        subgraph DataSub["Private Database Subnets (2 AZs)"]
            RDS[("RDS PostgreSQL (Multi-AZ Prod / Single-AZ Staging, KMS)")]
        end

        S3EP["S3 Gateway VPC Endpoint ($0)"]
    end

    S3[("Amazon S3 Private Bucket (ap-southeast-2, SSE-KMS)")]
    Secrets["AWS Secrets Manager & KMS"]
    CW["CloudWatch Logs & Alarms"]

    Internet --> Edge --> ALB --> EC2
    EC2 --> RDS
    EC2 --> S3EP --> S3
    EC2 --> NAT --> Internet
    EC2 -.->|IAM Role| Secrets
    EC2 -.->|IAM Role| CW
    SSM -.-> EC2
```
