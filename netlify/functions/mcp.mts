// MCP server for the shopping app, so an AI assistant can read and change
// the household's lists directly instead of driving the web page.
//
// Streamable HTTP, stateless: every request is one JSON-RPC message and gets
// one JSON answer back (no SSE stream, no session id). It speaks the protocol
// versions the Muse custom-connector client negotiates: 2025-11-25,
// 2025-06-18 and 2025-03-26.
//
//   POST /mcp  { jsonrpc: "2.0", id, method, params }
//
// Auth is the household code, exactly as for /api/sync: the `X-Household`
// header, or `Authorization: Bearer <code>`. Anyone with the code can read
// and change that household's lists, so only share it with your household.
// The code itself is never stored; the data lives under a hash of it, as in
// sync.mts.
//
// Writes reuse the same storage and revision scheme as /api/sync
// (netlify/functions/sync.mts): one JSON document per household in Netlify
// Blobs, with a revision number. A write reads the latest copy, applies the
// change, and only saves if nobody else saved since it looked
// (`onlyIfMatch` on the blob's etag). If another phone saved first, it reads
// the new copy and tries again, up to 5 times, so a phone saving at the same
// time is not wiped out. If both change the very same item, the last save wins.
//
// Tools: get_lists, get_list, add_item, tick_item, remove_item, create_list.
// Lists and meals, recipes, containers and the rest of the document are left
// alone; only the lists the tools touch are changed.
import { getDeployStore, getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const MAX_BODY_BYTES = 1_000_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const rpcOk = (id: unknown, result: unknown) => json({ jsonrpc: '2.0', id, result });
const rpcErr = (id: unknown, code: number, message: string) =>
  json({ jsonrpc: '2.0', id, error: { code, message } });

// A tool failure is reported in the result, not as an HTTP error, so the
// client can show the message and exit without replaying the call.
const toolOk = (result: unknown) => ({
  content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  structuredContent: result,
});
const toolErr = (message: string) => ({
  content: [{ type: 'text', text: message }],
  structuredContent: { error: message },
  isError: true,
});

// The household code: 16 characters from a 32-letter alphabet (no 0/O or 1/I),
// as in sync.mts. Accept it in X-Household, or as a bearer token so generic
// MCP clients that only send Authorization work too.
function householdCode(req: Request): string | null {
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const raw = req.headers.get('x-household') || bearer;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-HJ-NP-Z2-9]{16}$/.test(code) ? code : null;
}

// Production data lives in a site-wide store; previews and local dev get their
// own per-deploy store so testing never touches the real lists.
function households(context: Context) {
  const opts = { name: 'households', consistency: 'strong' as const };
  return context.deploy?.context === 'production' ? getStore(opts) : getDeployStore(opts);
}

async function blobKey(code: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return 'h/' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const capFirst = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;

class ToolError extends Error {}

// ---- Household document ----

type Item = {
  id: string; name: string; qty: string; num: number | null; unit: string;
  cat: string; note: string; price: number | null; done: boolean;
  srcs: string[]; added: number;
};
type ShoppingList = { id: string; name: string; items: Item[]; created: number };
type HouseholdData = { lists: ShoppingList[]; [key: string]: unknown };

function isData(x: unknown): x is HouseholdData {
  return !!x && typeof x === 'object' && Array.isArray((x as HouseholdData).lists);
}

async function loadHousehold(store: ReturnType<typeof households>, key: string) {
  const got = await store.getWithMetadata(key, { type: 'json' });
  if (!got) return null;
  if (!isData(got.data)) return null;
  return { rev: Number(got.metadata.rev) || 0, data: got.data as HouseholdData };
}

// Read the latest copy, apply `mutate` to it, and save it, retrying when
// another phone saved first. `mutate` returns what the tool should report.
async function updateHousehold(
  store: ReturnType<typeof households>,
  key: string,
  mutate: (data: HouseholdData) => unknown,
): Promise<{ rev: number; result: unknown }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const meta = await store.getMetadata(key);
    if (!meta) throw new ToolError('No household has that code. Join it in the app first, then try again.');
    const rev = Number(meta.metadata.rev) || 0;
    const data = await store.get(key, { type: 'json' });
    if (!isData(data)) throw new ToolError('That household’s data isn’t shopping data.');
    const copy = clone(data);
    const result = mutate(copy);
    const res = await store.set(key, JSON.stringify(copy), {
      metadata: { rev: rev + 1, at: Date.now() },
      onlyIfMatch: meta.etag,
    });
    if (res.modified) return { rev: rev + 1, result };
    // Someone else saved first: loop round, read their copy and try again.
  }
  throw new ToolError('Couldn’t save — the lists kept changing. Try again.');
}

// ---- Lists and items, as the app stores them ----

const publicItem = (i: Item) => ({
  id: i.id, name: i.name, qty: i.qty, num: i.num ?? null, unit: i.unit || '',
  cat: i.cat || '', note: i.note || '', price: i.price ?? null,
  done: !!i.done, srcs: Array.isArray(i.srcs) ? i.srcs : [], added: i.added,
});
const publicList = (l: ShoppingList) => ({
  id: l.id, name: l.name, created: l.created,
  toGet: l.items.filter(i => !i.done).length,
  inBasket: l.items.filter(i => i.done).length,
  items: l.items.map(publicItem),
});

function findList(data: HouseholdData, ref: { list_id?: unknown; list_name?: unknown }): ShoppingList {
  const lists = data.lists;
  if (typeof ref.list_id === 'string' && ref.list_id) {
    const byId = lists.find(l => l.id === ref.list_id);
    if (byId) return byId;
    throw new ToolError(`No list with id ${ref.list_id}.`);
  }
  if (typeof ref.list_name === 'string' && ref.list_name.trim()) {
    const byName = lists.find(l => l.name.toLowerCase() === ref.list_name.trim().toLowerCase());
    if (byName) return byName;
    throw new ToolError(`No list called “${ref.list_name.trim()}”.`);
  }
  if (!lists.length) throw new ToolError('This household has no lists yet.');
  return lists[0];
}

function findItem(data: HouseholdData, args: { item_id?: unknown; list_id?: unknown; list_name?: unknown }) {
  if (typeof args.item_id !== 'string' || !args.item_id) throw new ToolError('item_id is required.');
  const lists = args.list_id || args.list_name ? [findList(data, args)] : data.lists;
  for (const list of lists) {
    const index = list.items.findIndex(i => i.id === args.item_id);
    if (index >= 0) return { list, item: list.items[index], index };
  }
  throw new ToolError(`No item with id ${args.item_id} on that list.`);
}

function needString(args: Record<string, unknown>, field: string): string {
  const v = args[field];
  if (typeof v !== 'string' || !v.trim()) throw new ToolError(`${field} is required.`);
  return v.trim();
}
function optString(args: Record<string, unknown>, field: string): string {
  const v = args[field];
  return typeof v === 'string' ? v.trim() : '';
}

// "400g" -> { num: 400, unit: "g" }; "2" -> { num: 2, unit: "" }; anything else -> no number.
function parseQty(qty: string) {
  const m = qty.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z%]*)$/);
  return m ? { num: Number(m[1]), unit: m[2] || '' } : { num: null, unit: '' };
}

// ---- Tools ----

const TOOLS = [
  {
    name: 'get_lists',
    description: 'List every shopping list in the household, with all of their items and whether each item is ticked into the basket.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_list',
    description: 'Get one shopping list, with its items. Give list_id or list_name, or neither for the first list (usually Shopping).',
    inputSchema: {
      type: 'object',
      properties: {
        list_id: { type: 'string', description: 'Id of the list.' },
        list_name: { type: 'string', description: 'Name of the list, e.g. Shopping.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'add_item',
    description: 'Add an item to a list. If an item with the same name is already on the list and not yet ticked, it is returned unchanged instead of adding a duplicate.',
    inputSchema: {
      type: 'object',
      properties: {
        list_id: { type: 'string', description: 'Id of the list. Optional; defaults to the first list.' },
        list_name: { type: 'string', description: 'Name of the list. Optional; defaults to the first list.' },
        name: { type: 'string', description: 'Item name, e.g. milk.' },
        qty: { type: 'string', description: 'Quantity, e.g. 400g, 2, 1.5kg. Optional.' },
        cat: { type: 'string', description: 'Aisle, e.g. Dairy. Optional.' },
        note: { type: 'string', description: 'Note on the item. Optional.' },
        price: { type: 'number', description: 'Price in pounds, if known. Optional.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'tick_item',
    description: 'Tick an item into the basket, or untick it. Give item_id, and list_id or list_name if the item id could be on more than one list.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'string', description: 'Id of the item.' },
        list_id: { type: 'string', description: 'Id of the list. Optional.' },
        list_name: { type: 'string', description: 'Name of the list. Optional.' },
        done: { type: 'boolean', description: 'True to tick it into the basket, false to untick it. Defaults to true.' },
      },
      required: ['item_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_item',
    description: 'Remove an item from a list. Give item_id, and list_id or list_name if the item id could be on more than one list.',
    inputSchema: {
      type: 'object',
      properties: {
        item_id: { type: 'string', description: 'Id of the item.' },
        list_id: { type: 'string', description: 'Id of the list. Optional.' },
        list_name: { type: 'string', description: 'Name of the list. Optional.' },
      },
      required: ['item_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_list',
    description: 'Create a new empty shopping list.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name for the new list, e.g. Aldi.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
];

async function callTool(
  name: string,
  args: unknown,
  store: ReturnType<typeof households>,
  key: string,
) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new ToolError('Arguments must be an object.');
  const a = args as Record<string, unknown>;

  if (name === 'get_lists' || name === 'get_list') {
    const loaded = await loadHousehold(store, key);
    if (!loaded) throw new ToolError('No household has that code. Join it in the app first, then try again.');
    if (name === 'get_lists') return { rev: loaded.rev, lists: loaded.data.lists.map(publicList) };
    return { rev: loaded.rev, list: publicList(findList(loaded.data, a)) };
  }

  if (name === 'add_item') {
    const itemName = capFirst(needString(a, 'name'));
    const qty = optString(a, 'qty');
    const { num, unit } = parseQty(qty);
    const price = typeof a.price === 'number' && Number.isFinite(a.price) ? a.price : null;
    const { rev, result } = await updateHousehold(store, key, data => {
      const list = findList(data, a);
      const existing = list.items.find(i => !i.done && i.name.toLowerCase() === itemName.toLowerCase());
      if (existing) return { list: publicList(list), item: publicItem(existing), alreadyOnList: true };
      const item: Item = {
        id: uid(), name: itemName, qty, num, unit,
        cat: optString(a, 'cat'), note: optString(a, 'note'), price,
        done: false, srcs: [], added: Date.now(),
      };
      list.items.push(item);
      return { list: publicList(list), item: publicItem(item), alreadyOnList: false };
    });
    return { rev, ...(result as Record<string, unknown>) };
  }

  if (name === 'tick_item') {
    const done = a.done === undefined ? true : a.done === true;
    if (a.done !== undefined && typeof a.done !== 'boolean') throw new ToolError('done must be true or false.');
    const { rev, result } = await updateHousehold(store, key, data => {
      const found = findItem(data, a);
      found.item.done = done;
      return { list: publicList(found.list), item: publicItem(found.item) };
    });
    return { rev, ...(result as Record<string, unknown>) };
  }

  if (name === 'remove_item') {
    const { rev, result } = await updateHousehold(store, key, data => {
      const found = findItem(data, a);
      found.list.items.splice(found.index, 1);
      return { list: publicList(found.list), removed: publicItem(found.item) };
    });
    return { rev, ...(result as Record<string, unknown>) };
  }

  if (name === 'create_list') {
    const listName = needString(a, 'name');
    const { rev, result } = await updateHousehold(store, key, data => {
      if (data.lists.some(l => l.name.toLowerCase() === listName.toLowerCase())) {
        throw new ToolError(`There is already a list called “${listName}”.`);
      }
      const list: ShoppingList = { id: uid(), name: listName, items: [], created: Date.now() };
      data.lists.push(list);
      return { list: publicList(list) };
    });
    return { rev, ...(result as Record<string, unknown>) };
  }

  throw new ToolError(`Unknown tool: ${name}`);
}

// ---- MCP request handling ----

export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed. MCP uses POST.' }, 405);

  const code = householdCode(req);
  if (!code) return json({ error: 'Missing or invalid household code. Send it in the X-Household header, or as a bearer token.' }, 401);

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'Request too large' }, 413);
  let body: { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown } | null = null;
  try { body = JSON.parse(text); } catch { return rpcErr(null, -32700, 'Request was not valid JSON.'); }
  if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return rpcErr(body?.id ?? null, -32600, 'Request was not a valid JSON-RPC 2.0 message.');
  }

  // Notifications have no id and get no answer, just a 202.
  if (body.id === undefined) return new Response(null, { status: 202 });

  const id = body.id;
  const params = (body.params && typeof body.params === 'object' && !Array.isArray(body.params))
    ? body.params as Record<string, unknown> : {};

  if (body.method === 'initialize') {
    const wanted = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    const protocolVersion = SUPPORTED_PROTOCOLS.includes(wanted) ? wanted : '2025-06-18';
    return rpcOk(id, {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'shopping-app', version: '1.0.0' },
    });
  }

  if (body.method === 'ping') return rpcOk(id, {});

  if (body.method === 'tools/list') {
    return rpcOk(id, { tools: TOOLS });
  }

  if (body.method === 'tools/call') {
    const name = params.name;
    if (typeof name !== 'string' || !name) return rpcErr(id, -32602, 'Tool name is required.');
    const store = households(context);
    const key = await blobKey(code);
    try {
      const result = await callTool(name, params.arguments ?? {}, store, key);
      return rpcOk(id, toolOk(result));
    } catch (e) {
      if (e instanceof ToolError) return rpcOk(id, toolErr(e.message));
      return rpcOk(id, toolErr('Something went wrong saving the lists. Try again.'));
    }
  }

  return rpcErr(id, -32601, `Method not found: ${body.method}`);
};

export const config: Config = {
  path: '/mcp',
};
