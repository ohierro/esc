export interface IndexInfo {
  name: string;
  docsCount: number;
  health: 'green' | 'yellow' | 'red' | 'unknown';
}

export interface SearchParams {
  index: string;
  /** simple_query_string */
  queryText?: string;
  /** ISO-8601 o date-math ES ("now-15m") */
  dateRange?: { field: string; from?: string; to?: string };
  /** AND */
  termFilters?: Array<{ field: string; value: string }>;
  /** offset paginacion */
  from: number;
  /** tamano de pagina */
  size: number;
}

export interface EsHit {
  id: string;
  index: string;
  score: number | null;
  source: Record<string, unknown>;
}

export interface SearchResult {
  hits: EsHit[];
  total: number;
}

export interface EsClient {
  listIndices(): Promise<IndexInfo[]>;
  search(params: SearchParams): Promise<SearchResult>;
}
