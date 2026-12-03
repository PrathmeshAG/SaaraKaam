import { Children, cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

type TableElement = ReactElement<{ children?: ReactNode; [key: string]: unknown }>;
const isTag = (node: ReactNode, tag: string): node is TableElement =>
  isValidElement(node) && node.type === tag;
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (isValidElement<{ children?: ReactNode; [key: string]: unknown }>(node)) {
    if (node.props.children != null) return textOf(node.props.children);
    return Object.entries(node.props)
      .filter(([key, value]) => key !== "key" && key !== "ref" && !key.startsWith("on") && (typeof value === "string" || typeof value === "number"))
      .map(([, value]) => String(value))
      .join(" ");
  }
  return "";
}
function cellsOf(row: TableElement): ReactNode[] {
  const children = Children.toArray(row.props.children);
  return children.filter((x) => isTag(x, "td") || isTag(x, "th")).map((cell) => (cell as TableElement).props.children);
}

export function AdminDataTable({ children, label = "Data table" }: { children: ReactNode; label?: string }) {
  const table = Children.toArray(children).find((x) => isTag(x, "table"));
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: number; direction: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  if (!table || !isValidElement<{ children?: ReactNode; [key: string]: unknown }>(table)) return <>{children}</>;

  const sections = Children.toArray(table.props.children);
  const head = sections.find((x) => isTag(x, "thead")) as TableElement | undefined;
  const body = sections.find((x) => isTag(x, "tbody")) as TableElement | undefined;
  const headerRow = head ? Children.toArray(head.props.children).find((x) => isTag(x, "tr")) as TableElement | undefined : undefined;
  const headers = headerRow ? Children.toArray(headerRow.props.children).filter((x) => isTag(x, "th")) as TableElement[] : [];
  const allRows = body ? Children.toArray(body.props.children).filter((x) => isTag(x, "tr")) as TableElement[] : [];
  const dataRows = allRows.filter((row) => {
    const cells = Children.toArray(row.props.children).filter((x) => isTag(x, "td"));
    return cells.length > 0 && !cells.some((cell) => Boolean((cell.props as { colSpan?: number }).colSpan));
  });
  const filtered = dataRows.filter((row) => textOf(row).toLowerCase().includes(query.trim().toLowerCase()));
  const sorted = !sort ? filtered : [...filtered].sort((a, b) => {
      const av = textOf(cellsOf(a)[sort.column]).trim();
      const bv = textOf(cellsOf(b)[sort.column]).trim();
      const an = Number(av.replace(/[^\d.-]/g, ""));
      const bn = Number(bv.replace(/[^\d.-]/g, ""));
      const numeric = av !== "" && bv !== "" && Number.isFinite(an) && Number.isFinite(bn) && /\d/.test(av) && /\d/.test(bv);
      const result = numeric ? an - bn : av.localeCompare(bv, undefined, { numeric: true, sensitivity: "base" });
      return sort.direction === "asc" ? result : -result;
    });
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const visibleRows = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const enhancedHead = head && headerRow ? cloneElement(head, undefined,
    cloneElement(headerRow, undefined, ...headers.map((header, index) => {
      const title = textOf(header.props.children).trim();
      if (!title || title.toLowerCase() === "actions" || title === "—") return header;
      const active = sort?.column === index;
      const Icon = active ? sort.direction === "asc" ? ChevronUp : ChevronDown : ChevronsUpDown;
      return cloneElement(header, { "aria-sort": active ? (sort.direction === "asc" ? "ascending" : "descending") : "none" } as never,
        <button type="button" className="admin-sort-trigger" onClick={() => {
          setSort((old) => old?.column === index ? { column: index, direction: old.direction === "asc" ? "desc" : "asc" } : { column: index, direction: "asc" });
          setPage(0);
        }}>{header.props.children}<Icon size={13} aria-hidden="true"/></button>);
    }))) : head;
  const enhancedBody = body ? cloneElement(body, undefined, ...(visibleRows.length ? visibleRows : [
    <tr key="admin-empty"><td colSpan={Math.max(1, headers.length)} className="table-empty">{query.trim() ? "No records match your search." : "No records available."}</td></tr>,
  ])) : body;
  const enhancedTable = cloneElement(table, undefined, ...sections.map((section) => section === head ? enhancedHead : section === body ? enhancedBody : section));
  return (
    <section className="admin-data-table" aria-label={label}>
      <div className="admin-table-toolbar">
        <label className="admin-table-filter"><Search size={15}/><Input aria-label={`Filter ${label}`} placeholder="Filter loaded rows…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }}/></label>
        <label className="admin-page-size">Rows
          <select aria-label={`Rows per page in ${label}`} value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }}>
            {[25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="admin-table-total">{sorted.length} records</span>
      </div>
      <div className="table-scroll">{enhancedTable}</div>
      <div className="admin-table-pagination">
        <span>Showing {sorted.length ? safePage * pageSize + 1 : 0}–{Math.min((safePage + 1) * pageSize, sorted.length)} of {sorted.length}</span>
        <div>
          <button type="button" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</button>
          <span>Page {safePage + 1} of {pages}</span>
          <button type="button" disabled={safePage >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next</button>
        </div>
      </div>
    </section>
  );
}
