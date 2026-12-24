import type { Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import type { Plugin } from "unified";

// Leading spaces are captured so dropping a token doesn't leave a gap.
const CITATION_RE = /([ \t]*)\[chunk:(\d+)\]/g;

/**
 * Remark plugin that rewrites [chunk:N] tokens in text nodes into link
 * MDAST nodes with href `#chunk-N` when N is in the provided allowed
 * set, and removes tokens whose ids fall outside it. Pass undefined while
 * the answer is still streaming: the validated ids aren't known yet, so
 * every token stays as plain text.
 *
 * The link form keeps us inside react-markdown's standard component
 * mapping; intercept it via `components.a` and check for the `#chunk-`
 * href prefix to render the pill component instead of an anchor.
 *
 * mdast-util-find-and-replace skips code and inlineCode nodes by
 * default, so a [chunk:42] inside a code fence stays as code.
 */
export function remarkCitations(allowed?: Set<number>): Plugin<[], Root> {
  return () => (tree) => {
    findAndReplace(tree, [
      CITATION_RE,
      (_match: string, space: string, id: string) => {
        if (!allowed) return false;
        if (!allowed.has(Number(id))) return "";
        return [
          { type: "text", value: space },
          {
            type: "link",
            url: `#chunk-${id}`,
            children: [{ type: "text", value: `[${id}]` }],
          },
        ];
      },
    ]);
  };
}
