export type HistoryReturnContext = Readonly<{ recordId: string; expanded: boolean }>;

/** 保存値のIDだけを受け取り、外からの戻り先URLは使わない。 */
export function readHistoryReturn(search: string): HistoryReturnContext | null {
  const parameters = new URLSearchParams(search), recordId = parameters.get('record');
  if (!recordId || recordId.length > 256) return null;
  return { recordId, expanded: parameters.get('details') === '1' };
}

export function historyReturnHref(hash: string): string {
  const context = readHistoryReturn(hash.startsWith('#') ? hash.slice(1) : hash);
  if (!context) return '../history.html';
  const parameters = new URLSearchParams({ record: context.recordId });
  if (context.expanded) parameters.set('details', '1');
  return `../history.html?${parameters}`;
}
