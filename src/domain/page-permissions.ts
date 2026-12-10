// What decides which pages a viewer reads: the shared audience rule, plus that the parent page of a subpage has to be
// readable too. The query that applies this is `readablePageSql`.
export {
  audienceFilter as pageReadFilter,
  audienceInput as pageReadersInput,
  type AudienceProblem as PageReadersProblem,
  type GroupViewer as PageViewer,
} from './audience';
