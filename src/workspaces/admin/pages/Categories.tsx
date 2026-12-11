import { useState } from 'react';
import { Badge, Button, cardClass, EmptyState, figureClass, Notice } from '../../../components/ui';
import { CategoryForm } from '../../../features/catalog/CategoryForm';
import type { Catalog, Category } from '../../../features/catalog/service';

const destinations: Record<string, string> = { KITCHEN: 'Cocina', BAR: 'Barra' };

/** Categorías de la carta. El destino de impresión decide a dónde va la comanda de sus productos. */
export function Categories({ tenantId, catalog, reload }: { tenantId: string; catalog: Catalog; reload: () => void }) {
  const [editor, setEditor] = useState<Category | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const count = (id: string) => catalog.products.filter(product => product.category_id === id).length;
  const nextOrder = Math.max(-1, ...catalog.categories.map(category => category.sort_order ?? 0)) + 1;
  return <div className="flex flex-col gap-stack">
    {notice && <Notice tone="success">{notice}</Notice>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="m-0 text-muted">El destino decide si la comanda de sus productos sale en cocina o en barra.</p>
      <Button variant="primary" onClick={() => { setNotice(''); setEditor('new'); }}>Nueva categoría</Button>
    </div>
    {!catalog.categories.length ? <EmptyState title="Aún no hay categorías" description="Crea la primera para poder agregar productos." />
      : <ul className={`${cardClass} m-0 list-none overflow-hidden p-0`}>{catalog.categories.map(category => <li key={category.id} className="flex min-h-row flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-soft px-pad py-2 last:border-b-0">
        <span className={`${figureClass} w-8 text-lg text-muted`} title="Orden en la carta">{category.sort_order ?? 0}</span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="m-0 break-words font-semibold">{category.name}</p>
          <p className="m-0 text-sm text-muted">{count(category.id)} {count(category.id) === 1 ? 'producto' : 'productos'}</p>
        </div>
        <Badge tone="info">{destinations[category.print_destination] ?? category.print_destination}</Badge>
        <Button onClick={() => { setNotice(''); setEditor(category); }} aria-label={`Editar categoría ${category.name}`}>Editar</Button>
      </li>)}</ul>}
    {editor && <CategoryForm tenantId={tenantId} category={editor === 'new' ? undefined : editor} nextOrder={nextOrder} onClose={() => setEditor(null)} onSaved={() => { const created = editor === 'new'; setEditor(null); setNotice(created ? 'Categoría creada.' : 'Categoría guardada.'); reload(); }} />}
  </div>;
}
