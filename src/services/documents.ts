import { getSupabaseBrowser } from '@/lib/supabase/browser';
import {
  TEMPLATE_NAME, TEMPLATE_TRIGGER, docAssetKind,
  serializeDocument, serializeTemplate,
  type BusinessDocument, type DocKind, type DocumentTemplate,
} from '@/lib/documents';

/* Contratos/Orçamentos sem SQL novo:
 * - documento = linha em `assets` (RLS do dono, cascade com o cliente),
 *   kind Contrato/Orçamento e JSON tipado no content;
 * - modelo padrão por tipo = linha reservada em `automations`
 *   (client_id nulo, trigger reservado que nunca dispara), filtrada
 *   de toda a UI de Automações. Ver src/lib/documents.ts. */

async function ownerId(): Promise<string> {
  const { data } = await getSupabaseBrowser().auth.getUser();
  if (!data.user) throw new Error('Faça login para continuar.');
  return data.user.id;
}

export async function saveDocument(doc: BusinessDocument): Promise<void> {
  const sb = getSupabaseBrowser();
  const payload = {
    client_id: doc.clientId,
    kind: docAssetKind(doc.kind),
    title: doc.title.trim() || docAssetKind(doc.kind),
    content: serializeDocument(doc),
    url: null,
  };
  if (doc.id) {
    const { error } = await sb.from('assets').update(payload).eq('id', doc.id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await sb.from('assets')
    .insert({ ...payload, owner_id: await ownerId() });
  if (error) throw new Error(error.message);
}

export async function saveDocumentTemplate(
  kind: DocKind,
  template: DocumentTemplate,
  existingId?: string,
): Promise<void> {
  const sb = getSupabaseBrowser();
  const payload = {
    client_id: null,
    name: TEMPLATE_NAME[kind],
    trigger_event: TEMPLATE_TRIGGER,
    action: serializeTemplate(template),
    enabled: true,
  };
  if (existingId) {
    const { error } = await sb.from('automations').update(payload).eq('id', existingId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await sb.from('automations')
    .insert({ ...payload, owner_id: await ownerId() });
  if (error) throw new Error(error.message);
}
