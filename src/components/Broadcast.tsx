import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MessageCircle, UserPlus, Send, CheckCircle2, RefreshCw, Plus, Pencil, Trash2, X, Save, AlertCircle, Trash } from "lucide-react";

type OrderRow = { id:string; customer_name:string; customer_phone:string; order_code:string; created_at:string; status:string };
type SubscriptionRow = { id:string; product_name:string; store_orders?: { customer_name:string; customer_phone:string; order_code:string } };
type Prospect = { id:string; name:string; phone:string; phone_normalized:string; source:string; notes:string|null; contacted_at:string|null; created_at:string };
type Recipient = { key:string; name:string; phone:string; normalized:string; source:string; detail:string; existing:boolean };
type SendStatus = "process" | "success" | "failed";
type MarketingTemplate = { id:string; name:string; content:string };

const defaultMarketingTemplates:MarketingTemplate[] = [
 {id:"promo-produk",name:"Promo produk digital",content:"Halo {nama}! 👋\nAda promo menarik untuk produk digital di Bangnet Store. Yuk cek penawaran kami di {link}\n\nInfo produk: {produk}\n\nJika tidak ingin menerima pesan promosi, balas STOP."},
 {id:"promo-internet",name:"Promo paket internet",content:"Halo {nama}! 👋\nSedang mencari paket internet? Bangnet Store punya pilihan paket menarik untuk kebutuhanmu.\n\nLihat katalog dan pilih paket di {link}\n\nJika tidak ingin menerima pesan promosi, balas STOP."},
 {id:"follow-up",name:"Follow-up calon pelanggan",content:"Halo {nama}, apa kabar? 😊\nKami ingin menindaklanjuti ketertarikan Anda pada {produk}. Jika masih membutuhkan informasi, silakan kunjungi {link}.\n\nJika tidak ingin menerima pesan promosi, balas STOP."},
 {id:"pelanggan-lama",name:"Penawaran pelanggan",content:"Halo {nama}! Terima kasih telah menggunakan layanan Bangnet Store. 🙏\nAda pilihan produk dan penawaran terbaru yang mungkin cocok untuk Anda. Cek di {link}\n\nJika tidak ingin menerima pesan promosi, balas STOP."}
];

const normalizePhone = (value:string) => {
 let n = String(value || "").replace(/\D/g,"");
 if (n.startsWith("00")) n = n.slice(2);
 if (n.startsWith("0")) n = "62" + n.slice(1);
 else if (n.startsWith("8")) n = "62" + n;
 return n;
};

function readTemplates():MarketingTemplate[] {
 try {
  const raw = localStorage.getItem("bangnet-broadcast-templates");
  if (!raw) return defaultMarketingTemplates;
  const parsed:unknown = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed.every(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.content === "string")) return parsed as MarketingTemplate[];
 } catch { /* use defaults when browser storage is unavailable or invalid */ }
 return defaultMarketingTemplates;
}

export default function Broadcast({db,orders,subscriptions,onNotice}:{db:SupabaseClient;orders:OrderRow[];subscriptions:SubscriptionRow[];onNotice:(message:string)=>void}) {
 const [prospects,setProspects] = useState<Prospect[]>([]);
 const [loading,setLoading] = useState(false);
 const [phoneList,setPhoneList] = useState("");
 const [newPhoneNumbers,setNewPhoneNumbers] = useState<string[]>([]);
 const [sendStatuses,setSendStatuses] = useState<Record<string,SendStatus>>({});
 const [message,setMessage] = useState("Halo {nama}! 👋\nAda promo menarik dari Bangnet Store. Yuk cek produk digital kami di {link}\n\nJika tidak ingin menerima pesan promosi, balas STOP.");
 const [link,setLink] = useState("https://toko.bangnet.store");
 const [templates,setTemplates] = useState<MarketingTemplate[]>(readTemplates);
 const [templateName,setTemplateName] = useState("");
 const [templateDraft,setTemplateDraft] = useState("");
 const [editingTemplateId,setEditingTemplateId] = useState<string|null>(null);
 const [showTemplateEditor,setShowTemplateEditor] = useState(false);

 async function load() {
  setLoading(true);
  const {data,error} = await db.from("broadcast_prospects").select("*").order("created_at",{ascending:false});
  if (error) onNotice("Gagal memuat calon pelanggan tersimpan: " + error.message);
  else setProspects((data || []) as Prospect[]);
  setLoading(false);
 }

 useEffect(() => { void load(); }, []);
 useEffect(() => {
  try { localStorage.setItem("bangnet-broadcast-templates",JSON.stringify(templates)); }
  catch { onNotice("Template hanya tersimpan sementara karena penyimpanan browser tidak tersedia."); }
 },[templates]);

 const recipients = useMemo(() => {
  const map = new Map<string,Recipient>();
  const add = (r:Recipient) => {
   if (!r.normalized || r.normalized.length < 10 || r.normalized.length > 15) return;
   const old = map.get(r.normalized);
   if (old) {
    map.set(r.normalized,{...old,...r,existing:old.existing || r.existing,source:[...new Set([old.source,r.source])].join(" + ")});
   } else map.set(r.normalized,r);
  };
  prospects.forEach(p => add({key:"p:"+p.id,name:p.name || "Pelanggan",phone:p.phone,normalized:p.phone_normalized || normalizePhone(p.phone),source:"Calon pelanggan tersimpan",detail:p.notes || "Kontak calon pelanggan",existing:false}));
  newPhoneNumbers.forEach(n => add({key:"temp:"+n,name:"Pelanggan",phone:n,normalized:n,source:"Input nomor baru",detail:"Kontak yang dimasukkan pada sesi ini",existing:false}));
  orders.forEach(o => add({key:"o:"+o.id,name:o.customer_name || "Pelanggan",phone:o.customer_phone,normalized:normalizePhone(o.customer_phone),source:"Pernah checkout",detail:o.order_code,existing:true}));
  subscriptions.forEach(s => {
   const o = s.store_orders;
   if (o) add({key:"s:"+s.id,name:o.customer_name || "Pelanggan",phone:o.customer_phone,normalized:normalizePhone(o.customer_phone),source:"Pernah menerima produk",detail:s.product_name,existing:true});
  });
  return [...map.values()].filter(r => !r.existing).sort((a,b) => a.normalized.localeCompare(b.normalized));
 },[prospects,newPhoneNumbers,orders,subscriptions]);

 const rendered = (r:Recipient) => message
  .replace(/\{nama\}/g,r.name && r.name !== r.phone ? r.name : "Pelanggan")
  .replace(/\{link\}/g,link.trim())
  .replace(/\{produk\}/g,r.detail || "produk Bangnet Store");

 function addPhoneList(e:FormEvent<HTMLFormElement>) {
  e.preventDefault();
  const raw = phoneList.split(/[\n,;]+/).map(value => value.trim()).filter(Boolean);
  const normalized = raw.map(normalizePhone);
  const valid = normalized.filter(value => value.length >= 10 && value.length <= 15);
  const unique = [...new Set(valid)];
  const invalid = raw.length - valid.length;
  if (!unique.length) { onNotice("Tidak ada nomor valid. Periksa format nomor WhatsApp."); return; }
  const existingSet = new Set(recipients.map(r => r.normalized));
  const added = unique.filter(value => !existingSet.has(value));
  setNewPhoneNumbers(current => [...new Set([...current,...added])]);
  setPhoneList("");
  if (added.length) onNotice(added.length + " nomor berhasil ditambahkan. " + (invalid ? invalid + " entri tidak valid dilewati." : "Nomor duplikat disatukan."));
  else onNotice("Semua nomor sudah ada di daftar. Tidak ada duplikat yang ditambahkan.");
 }

 function clearTemporaryNumbers() {
  setNewPhoneNumbers([]);
  setSendStatuses({});
  onNotice("Nomor yang dimasukkan pada sesi ini telah dihapus.");
 }

 function setSendStatus(phone:string,status:SendStatus) {
  setSendStatuses(current => ({...current,[phone]:status}));
 }

 function openWhatsApp(r:Recipient) {
  if (!message.trim()) { onNotice("Isi pesan WhatsApp terlebih dahulu."); return; }
  if (!link.trim()) { onNotice("Isi link toko terlebih dahulu."); return; }
  const url = "https://wa.me/" + r.normalized + "?text=" + encodeURIComponent(rendered(r));
  window.open(url,"_blank","noopener,noreferrer");
  setSendStatus(r.normalized,"process");
  onNotice("Chat WhatsApp dibuka untuk " + r.normalized + ". Periksa pesan lalu tekan Kirim di WhatsApp.");
 }

 function startNewTemplate() {
  setEditingTemplateId(null);
  setTemplateName("");
  setTemplateDraft(message);
  setShowTemplateEditor(true);
 }

 function editTemplate(template:MarketingTemplate) {
  setEditingTemplateId(template.id);
  setTemplateName(template.name);
  setTemplateDraft(template.content);
  setShowTemplateEditor(true);
 }

 function saveTemplate() {
  const title = templateName.trim();
  const content = templateDraft.trim();
  if (!title || !content) { onNotice("Nama dan isi template wajib diisi."); return; }
  if (editingTemplateId) setTemplates(current => current.map(item => item.id === editingTemplateId ? {...item,name:title,content} : item));
  else setTemplates(current => [...current,{id:"custom-"+Date.now(),name:title,content}]);
  setMessage(content);
  setShowTemplateEditor(false);
  setEditingTemplateId(null);
  setTemplateName("");
  onNotice("Template berhasil disimpan dan diterapkan ke editor pesan.");
 }

 function deleteTemplate(id:string) {
  setTemplates(current => current.filter(item => item.id !== id));
  if (editingTemplateId === id) { setEditingTemplateId(null); setShowTemplateEditor(false); }
  onNotice("Template berhasil dihapus.");
 }

 const statusLabel = (phone:string) => {
  const status = sendStatuses[phone];
  if (status === "process") return "Chat dibuka · menunggu konfirmasi";
  if (status === "success") return "Berhasil dikirim";
  if (status === "failed") return "Gagal dikirim";
  return "Belum dikirim";
 };

 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-3">
   <div>
    <div className="text-xs font-bold uppercase tracking-[.2em] text-mint">WhatsApp marketing</div>
    <h1 className="mt-2 text-2xl font-black">Broadcast</h1>
    <p className="mt-1 text-sm text-slate-400">Alur pengguna baru: masukkan nomor, pilih template, lalu kirim secara manual melalui WhatsApp.</p>
   </div>
   <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-3 text-xs font-bold">
    <RefreshCw size={15} className={loading ? "animate-spin" : ""}/>Refresh kontak tersimpan
   </button>
  </div>

  <div className="grid gap-3 sm:grid-cols-3">
   <div className="rounded-2xl border border-line bg-panel p-4"><div className="text-xs text-slate-400">Total kontak baru</div><div className="mt-2 text-2xl font-black">{recipients.length}</div></div>
   <div className="rounded-2xl border border-line bg-panel p-4"><div className="text-xs text-slate-400">Chat dibuka</div><div className="mt-2 text-2xl font-black text-amber-300">{Object.values(sendStatuses).filter(x => x === "process").length}</div></div>
   <div className="rounded-2xl border border-line bg-panel p-4"><div className="text-xs text-slate-400">Berhasil / Gagal</div><div className="mt-2 text-2xl font-black text-mint">{Object.values(sendStatuses).filter(x => x === "success").length}<span className="px-1 text-slate-500">/</span><span className="text-rose-400">{Object.values(sendStatuses).filter(x => x === "failed").length}</span></div></div>
  </div>

  <section className="rounded-2xl border border-line bg-panel p-5">
   <div className="mb-3 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint/10 text-sm font-black text-mint">1</span><h2 className="font-bold">Masukkan daftar nomor WhatsApp</h2></div>
   <form onSubmit={addPhoneList}>
    <label className="block text-xs font-semibold text-slate-300">Nomor WhatsApp<textarea required rows={6} value={phoneList} onChange={e => setPhoneList(e.target.value)} className="mt-2 w-full resize-y rounded-xl border border-line bg-ink px-3 py-3 text-sm leading-6" placeholder={"081234567890, 081234567891\natau satu nomor per baris"}/></label>
    <p className="mt-2 text-[11px] leading-5 text-slate-400">Pisahkan dengan koma, titik koma, atau baris baru. Nomor 08 otomatis menjadi 62. Nomor duplikat disatukan. Nomor input tidak disimpan ke database atau riwayat dan hanya berlaku selama halaman ini terbuka.</p>
    <div className="mt-3 flex flex-wrap items-center gap-2">
     <button type="submit" disabled={!phoneList.trim()} className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-3 text-xs font-bold"><UserPlus size={15}/>Tambahkan nomor</button>
     <span className="text-xs text-slate-400">{recipients.length} kontak unik tersedia</span>
     {newPhoneNumbers.length > 0 && <button type="button" onClick={clearTemporaryNumbers} className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-2 text-xs text-rose-300"><Trash size={13}/>Hapus nomor input</button>}
    </div>
   </form>
  </section>

  <section className="rounded-2xl border border-line bg-panel p-5">
   <div className="mb-3 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint/10 text-sm font-black text-mint">2</span><h2 className="font-bold">Pilih template pesan marketing</h2></div>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="text-xs text-slate-400">Pilih template untuk mengisi editor pesan. Anda tetap dapat mengubah isi pesan sebelum membuka WhatsApp.</p>
    <button type="button" onClick={startNewTemplate} className="inline-flex items-center gap-2 rounded-xl bg-brand px-3 py-2 text-xs font-bold"><Plus size={15}/>Tambah template</button>
   </div>
   <div className="mt-4 grid gap-3 sm:grid-cols-2">
    {templates.map(template => <div key={template.id} className="rounded-xl border border-line bg-ink/50 p-3">
     <div className="font-semibold text-sm">{template.name}</div>
     <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-slate-400">{template.content}</p>
     <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={() => {setMessage(template.content);onNotice("Template " + template.name + " diterapkan.");}} className="rounded-lg bg-mint/10 px-3 py-2 text-xs font-bold text-mint">Gunakan template</button>
      <button type="button" onClick={() => editTemplate(template)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs"><Pencil size={12}/>Edit</button>
      <button type="button" onClick={() => deleteTemplate(template.id)} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-3 py-2 text-xs text-rose-300"><Trash2 size={12}/>Hapus</button>
     </div>
    </div>)}
   </div>
   {templates.length === 0 && <p className="mt-4 text-sm text-slate-400">Belum ada template. Tambahkan template pertama Anda.</p>}
   {showTemplateEditor && <div className="mt-5 rounded-xl border border-mint/30 bg-ink p-4">
    <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-sm">{editingTemplateId ? "Edit template" : "Tambah template baru"}</h3><button type="button" onClick={() => setShowTemplateEditor(false)} className="rounded-lg p-1 text-slate-400"><X size={17}/></button></div>
    <label className="block text-xs font-semibold text-slate-300">Nama template<input value={templateName} onChange={e => setTemplateName(e.target.value)} maxLength={80} className="mt-2 w-full rounded-xl border border-line bg-panel px-3 py-3 text-sm" placeholder="Contoh: Promo akhir bulan"/></label>
    <label className="mt-3 block text-xs font-semibold text-slate-300">Isi pesan<textarea rows={7} maxLength={3000} value={templateDraft} onChange={e => setTemplateDraft(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-panel px-3 py-3 text-sm leading-6" placeholder="Tulis pesan marketing..."/></label>
    <p className="mt-2 text-[10px] text-slate-500">Variabel tersedia: {"{nama}"}, {"{produk}"}, {"{link}"}.</p>
    <div className="mt-3 flex gap-2"><button type="button" onClick={saveTemplate} className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold"><Save size={14}/>Simpan template</button><button type="button" onClick={() => setShowTemplateEditor(false)} className="rounded-xl border border-line px-4 py-2 text-xs">Batal</button></div>
   </div>}
  </section>

  <section className="rounded-2xl border border-line bg-panel p-5">
   <div className="mb-3 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint/10 text-sm font-black text-mint">3</span><h2 className="font-bold">Periksa pesan dan kirim melalui WhatsApp</h2></div>
   <label className="block text-xs font-semibold text-slate-300">Link toko<input value={link} onChange={e => setLink(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-ink px-3 py-3 text-sm"/></label>
   <label className="mt-3 block text-xs font-semibold text-slate-300">Isi pesan<textarea rows={7} maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} className="mt-2 w-full resize-y rounded-xl border border-line bg-ink px-3 py-3 text-sm leading-6"/></label>
   <p className="mt-2 text-[10px] text-slate-500">Variabel otomatis: {"{nama}"}, {"{produk}"}, dan {"{link}"}. Pesan dibuka di WhatsApp sebagai draft; admin tetap menekan tombol Kirim di WhatsApp.</p>
   <div className="mt-4 flex items-center gap-2"><MessageCircle size={16} className="text-mint"/><span className="text-sm font-semibold">Daftar pengiriman ({recipients.length})</span></div>
   {recipients.length === 0 ? <div className="mt-3 rounded-xl border border-dashed border-line p-5 text-center text-sm text-slate-400">Masukkan nomor WhatsApp pada langkah 1 untuk memulai pengiriman.</div> :
    <div className="mt-3 space-y-2">{recipients.map(r => <div key={r.normalized} className="flex flex-col gap-3 rounded-xl border border-line bg-ink/40 p-3 sm:flex-row sm:items-center">
     <div className="min-w-0 flex-1"><div className="font-semibold text-sm">{r.name} <span className="font-normal text-slate-400">· {r.normalized}</span></div><div className="mt-1 text-xs text-slate-400">{r.source} · {statusLabel(r.normalized)}</div></div>
     <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => openWhatsApp(r)} disabled={!message.trim() || !link.trim()} className="inline-flex items-center gap-2 rounded-lg bg-mint/10 px-3 py-2 text-xs font-bold text-mint"><Send size={13}/>Buka WhatsApp</button>
      <button type="button" onClick={() => setSendStatus(r.normalized,"success")} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300"><CheckCircle2 size={13}/>Berhasil</button>
      <button type="button" onClick={() => setSendStatus(r.normalized,"failed")} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-3 py-2 text-xs text-rose-300"><AlertCircle size={13}/>Gagal</button>
     </div>
    </div>)}</div>
   }
   <p className="mt-3 text-[11px] text-slate-400">Status Berhasil/Gagal diubah manual setelah admin memeriksa hasil pengiriman di WhatsApp. Tidak ada pengiriman otomatis atau WhatsApp Business API.</p>
  </section>
 </div>;
}
