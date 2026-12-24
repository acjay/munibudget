/**
 * A chart's table view: every value the chart shows, as a plain table behind a "Show the numbers"
 * toggle, so no value depends on seeing colors or hovering.
 */

import type { ReactElement } from 'react';

type DataTableProps = {
  caption: string;
  headers: string[];

  /** The cells of each row, as text. The first cell names the row. */
  rows: string[][];
};

export function DataTable({ caption, headers, rows }: DataTableProps): ReactElement {
  return (
    <details className="data-table">
      <summary>Show the numbers</summary>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={index}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
