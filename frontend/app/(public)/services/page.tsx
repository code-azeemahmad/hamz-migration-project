import type { Metadata } from "next";
import { ContentList, ContentPage, TextLink } from "@/components/public/content-page";

export const metadata: Metadata = {
  title: "Services",
  description: "Skilled, employer sponsored, partner and family, and student visa help from a registered migration agent in Melbourne.",
};

export default function ServicesPage() {
  return (
    <ContentPage
      title="Services"
      intro={
        <p>
          We help people in Australia and overseas understand their visa options, prepare a
          strong application and keep track of it until a decision is made.
        </p>
      }
      sections={[
        {
          id: "skilled-migration",
          heading: "Skilled migration",
          body: (
            <>
              <p>
                For skilled workers who want to live in Australia permanently or work in a
                regional area. Common visas include the Skilled Independent visa (subclass 189),
                the Skilled Nominated visa (subclass 190) and the Skilled Work Regional
                (Provisional) visa (subclass 491).
              </p>
              <p>These visas are points-tested. Most applicants need:</p>
              <ContentList
                items={[
                  "a suitable skills assessment for an eligible occupation",
                  "an expression of interest, and an invitation to apply",
                  "English test results, and to meet the age requirement",
                  "for subclass 190 and 491, a nomination from a state or territory (or, for 491, sponsorship by an eligible relative)",
                ]}
              />
              <p>
                We help you choose an occupation and assessing authority, check your points,
                and plan the order of each step.
              </p>
            </>
          ),
        },
        {
          id: "employer-sponsored",
          heading: "Employer sponsored visas",
          body: (
            <>
              <p>
                For workers whose employer in Australia wants to sponsor them, and for employers
                who want to sponsor a worker. Visas include the Skills in Demand visa
                (subclass 482), the Employer Nomination Scheme (subclass 186) and the Skilled
                Employer Sponsored Regional (Provisional) visa (subclass 494).
              </p>
              <p>
                Sponsored visas have three parts: the business becomes a sponsor, it nominates
                the position, and the worker applies for the visa. We help both sides prepare
                each part.
              </p>
            </>
          ),
        },
        {
          id: "family",
          heading: "Partner and family visas",
          body: (
            <>
              <p>
                For partners, children and parents of Australian citizens, permanent residents
                and eligible New Zealand citizens. Partner visas can be applied for in Australia
                (subclasses 820 and 801) or from outside Australia (subclasses 309 and 100).
              </p>
              <p>
                Partner applications rely on evidence of your relationship. We help you work
                out what to collect and present it clearly.
              </p>
            </>
          ),
        },
        {
          id: "student",
          heading: "Student visas",
          body: (
            <p>
              For people who want to study in Australia on a Student visa (subclass 500), and
              graduates looking at what comes next. See{" "}
              <TextLink href="/study-in-australia">Study in Australia</TextLink>.
            </p>
          ),
        },
        {
          id: "refusals",
          heading: "Refusals and reviews",
          body: (
            <p>
              If a visa has been refused or cancelled, time limits for a review are short. See{" "}
              <TextLink href="/art-appeals">ART and appeals</TextLink>.
            </p>
          ),
        },
        {
          id: "official-information",
          heading: "Official information",
          body: (
            <p>
              Visa requirements change. The Department of Home Affairs publishes the current
              rules for every visa at{" "}
              <TextLink href="https://immi.homeaffairs.gov.au">immi.homeaffairs.gov.au</TextLink>.
              We confirm what applies to you during your consultation.
            </p>
          ),
        },
      ]}
    />
  );
}
