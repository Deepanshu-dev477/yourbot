/** The public docs pages. No file access here, so client components (the nav) can import it. */
export interface DocPage {
  slug: string[];
  title: string;
  file: string;
  /** H2 sections left out of the public page (internal endpoints). */
  omitSections?: RegExp;
}

export const DOC_PAGES: DocPage[] = [
  { slug: [], title: "Install the widget", file: "docs/WIDGET_INTEGRATION.md" },
  { slug: ["api"], title: "API reference", file: "docs/API.md", omitSections: /^Dashboard endpoints/ },
  { slug: ["examples", "admin-panel"], title: "Example: admin panel", file: "examples/admin-panel/README.md" },
];

export const docHref = (p: DocPage) => `/docs${p.slug.length ? `/${p.slug.join("/")}` : ""}`;
