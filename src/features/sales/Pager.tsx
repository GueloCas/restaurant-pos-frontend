import { Button } from '../../components/ui';
import { pageCount, pageSize } from './model';

export function Pager({ count, page, noun, onPage }: { count: number; page: number; noun: [singular: string, plural: string]; onPage: (page: number) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="m-0 text-sm text-muted">{count} {count === 1 ? noun[0] : noun[1]} · Página {page + 1} de {pageCount(count)}</p>
    <div className="flex gap-3">
      <Button disabled={page === 0} onClick={() => onPage(page - 1)}>Anterior</Button>
      <Button disabled={(page + 1) * pageSize >= count} onClick={() => onPage(page + 1)}>Siguiente</Button>
    </div>
  </div>;
}
