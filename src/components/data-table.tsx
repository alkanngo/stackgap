/** A plain ruled table; numeric columns are right aligned with tabular figures. */
export type Column<Row> = {
  key: string;
  header: string;
  numeric?: boolean;
  cell: (row: Row) => React.ReactNode;
};

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
}: {
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
}) {
  const align = (c: Column<Row>) => (c.numeric ? "text-right" : "text-left");
  return (
    <div className="across overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="pb-2 text-left font-semibold">{caption}</caption>
        <thead>
          <tr className="border-b border-ink">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`px-2 py-2 font-semibold ${align(c)}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-hairline">
              {columns.map((c, i) =>
                i === 0 ? (
                  <th key={c.key} scope="row" className={`px-2 py-2 font-normal ${align(c)}`}>
                    {c.cell(row)}
                  </th>
                ) : (
                  <td key={c.key} className={`px-2 py-2 ${align(c)}`}>
                    {c.cell(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
