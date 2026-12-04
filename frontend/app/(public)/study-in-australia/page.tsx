import type { Metadata } from "next";
import { ContentList, ContentPage, TextLink } from "@/components/public/content-page";

export const metadata: Metadata = {
  title: "Study in Australia",
  description: "Help with the Australian Student visa (subclass 500), from choosing a course to options after graduation.",
};

export default function StudyInAustraliaPage() {
  return (
    <ContentPage
      title="Study in Australia"
      intro={
        <p>
          Guidance for students applying for the Student visa (subclass 500), and for graduates
          planning their next step.
        </p>
      }
      sections={[
        {
          heading: "Who this is for",
          body: (
            <p>
              Students in Pakistan and elsewhere who plan to study in Australia, students already
              in Australia who need a new visa, and their families.
            </p>
          ),
        },
        {
          heading: "What a student visa involves",
          body: (
            <>
              <p>Most student visa applicants need:</p>
              <ContentList
                items={[
                  "a Confirmation of Enrolment from an Australian education provider",
                  "to meet the Genuine Student requirement",
                  "evidence that they can pay for travel, course fees and living costs",
                  "English test results, where required",
                  "Overseas Student Health Cover for the whole stay",
                ]}
              />
            </>
          ),
        },
        {
          heading: "How we help",
          body: (
            <ContentList
              items={[
                "Talking through your study plans and how they fit your goals",
                "Preparing your answers for the Genuine Student requirement",
                "Checking your financial evidence before you apply",
                "Lodging your application and answering requests from the Department",
              ]}
            />
          ),
        },
        {
          heading: "After you graduate",
          body: (
            <p>
              Some graduates may be eligible for a Temporary Graduate visa (subclass 485) or a
              skilled visa. Eligibility depends on your course, age, English and other
              requirements, so it is worth planning early. See{" "}
              <TextLink href="/services#skilled-migration">skilled migration</TextLink>.
            </p>
          ),
        },
        {
          heading: "Official information",
          body: (
            <p>
              Current requirements are published by the Department of Home Affairs at{" "}
              <TextLink href="https://immi.homeaffairs.gov.au">immi.homeaffairs.gov.au</TextLink>.
            </p>
          ),
        },
      ]}
    />
  );
}
