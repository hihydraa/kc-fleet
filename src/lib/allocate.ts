/**
 * Matching a payment to invoices.
 *
 * Pure: no database, no clock. Deciding which bills a payment clears is the
 * step where a mistake turns into a wrong debt on a customer's account, so it
 * is kept where it can be tested exhaustively.
 *
 * Rule, as agreed: oldest first, and an invoice is either cleared in full or
 * not touched. Part-paying a single invoice leaves a stub that has to be
 * reconciled by hand in Vansale later, so the leftover is reported as a
 * remainder instead and a person decides what to do with it.
 */

export type OpenInvoice = {
  document_no: string;
  outstanding: number;
  doc_date: string | null;
  overdue_days: number;
};

export type AllocationLine = {
  document_no: string;
  amount: number;
  outstanding_before: number;
  partial: boolean;
};

export type Allocation = {
  lines: AllocationLine[];
  allocated: number;
  remainder: number;
  /** Invoices left untouched because the money ran out. */
  untouched: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Oldest first. Invoices with no date are treated as newest, not as 1970. */
export function fifoOrder(invoices: OpenInvoice[]): OpenInvoice[] {
  return [...invoices].sort((a, b) => {
    if (a.doc_date && b.doc_date) {
      if (a.doc_date !== b.doc_date) return a.doc_date < b.doc_date ? -1 : 1;
    } else if (a.doc_date !== b.doc_date) {
      return a.doc_date ? -1 : 1;
    }
    return a.document_no < b.document_no ? -1 : 1;
  });
}

export function allocateFifo(
  amount: number,
  invoices: OpenInvoice[],
  opts: { allowPartial?: boolean; only?: string[] } = {}
): Allocation {
  let remaining = round2(amount);
  const lines: AllocationLine[] = [];

  let pool = fifoOrder(invoices).filter((i) => i.outstanding > 0);
  if (opts.only && opts.only.length > 0) {
    // A customer who named the invoices they are paying overrides FIFO, but
    // the order among the named ones is still oldest first.
    const want = new Set(opts.only);
    pool = pool.filter((i) => want.has(i.document_no));
  }

  for (const inv of pool) {
    if (remaining <= 0) break;
    const due = round2(inv.outstanding);
    if (remaining >= due) {
      lines.push({ document_no: inv.document_no, amount: due, outstanding_before: due, partial: false });
      remaining = round2(remaining - due);
    } else if (opts.allowPartial) {
      lines.push({
        document_no: inv.document_no, amount: remaining, outstanding_before: due, partial: true,
      });
      remaining = 0;
      break;
    } else {
      // Not enough for this one. Stop rather than skip ahead to a smaller,
      // newer invoice: paying a newer bill while an older one stands would
      // make the ageing report wrong.
      break;
    }
  }

  const allocated = round2(lines.reduce((s, l) => s + l.amount, 0));
  return {
    lines,
    allocated,
    remainder: round2(amount - allocated),
    untouched: pool.length - lines.length,
  };
}
