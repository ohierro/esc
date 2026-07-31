/** Fixture: respuesta de search(...) con hits.hits de 3 documentos y hits.total.value=3. */
export const searchResponseFixture = {
  hits: {
    total: { value: 3, relation: 'eq' },
    hits: [
      { _id: '1', _index: 'logs', _score: 1.2, _source: { message: 'a' } },
      { _id: '2', _index: 'logs', _score: 0.9, _source: { message: 'b' } },
      { _id: '3', _index: 'logs', _score: null, _source: { message: 'c' } },
    ],
  },
};
