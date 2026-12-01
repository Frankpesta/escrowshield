import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { JsonLd } from "./primitives";
import { Markdown } from "./markdown";

export type FaqItem = { slug: string; title: string; body: string };

/** FAQ accordion (content from the CMS) with FAQPage structured data. */
export function FaqAccordion({ items, jsonLd = true }: { items: FaqItem[]; jsonLd?: boolean }) {
  if (items.length === 0) return null;
  return (
    <>
      <Accordion type="single" collapsible className="divide-y rounded-2xl border bg-white">
        {items.map((f) => (
          <AccordionItem key={f.slug} id={f.slug} value={f.slug} className="scroll-mt-24 border-0 px-5">
            <AccordionTrigger className="py-5 text-left font-heading text-base font-semibold text-navy-900 hover:no-underline">
              {f.title}
            </AccordionTrigger>
            <AccordionContent className="pb-5 text-muted-foreground">
              <Markdown source={f.body} compact />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      {jsonLd && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: items.map((f) => ({
              "@type": "Question",
              name: f.title,
              acceptedAnswer: { "@type": "Answer", text: f.body.replace(/\*\*|\[|\]\([^)]*\)/g, "") },
            })),
          }}
        />
      )}
    </>
  );
}
