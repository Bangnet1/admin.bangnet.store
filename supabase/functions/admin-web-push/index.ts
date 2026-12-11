import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-admin-push-secret","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  const secret=Deno.env.get("ADMIN_PUSH_WEBHOOK_SECRET");
  if(!secret||req.headers.get("x-admin-push-secret")!==secret)return json({error:"Unauthorized"},401);
  const publicKey=Deno.env.get("VAPID_PUBLIC_KEY"),privateKey=Deno.env.get("VAPID_PRIVATE_KEY"),subject=Deno.env.get("VAPID_SUBJECT")||"mailto:admin@bangnet.store";
  if(!publicKey||!privateKey)return json({error:"VAPID keys are not configured"},500);
  let event:any;try{event=await req.json()}catch{return json({error:"Invalid JSON"},400)}
  if(event?.table!=="store_orders"||!["INSERT","UPDATE"].includes(event.type))return json({ignored:true});
  const record=event.record||{},old=event.old_record||{};
  let title="",body="";
  if(event.type==="INSERT"){title="Pesanan baru masuk";body=(record.order_code||"Pesanan baru")+" · "+(record.customer_name||"Pelanggan")}
  else if(record.payment_proof_path&&record.payment_proof_path!==old.payment_proof_path){title="Bukti pembayaran masuk";body=(record.order_code||"Pesanan")+" · Menunggu verifikasi admin"}
  else return json({ignored:true});
  const url=Deno.env.get("SUPABASE_URL")!;
  const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}"),secretKey=keys.default;
  if(!secretKey)return json({error:"Supabase secret API key unavailable"},500);
  const supabase=createClient(url,secretKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:subs,error}=await supabase.from("admin_push_subscriptions").select("id,endpoint,p256dh,auth");
  if(error)return json({error:"Could not load subscriptions"},500);
  webpush.setVapidDetails(subject,publicKey,privateKey);
  const payload=JSON.stringify({title,body,url:"/",tag:"bangnet-"+(event.type==="INSERT"?"new-order":"payment-proof")});
  let sent=0,removed=0;
  await Promise.all((subs||[]).map(async sub=>{
    try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},payload);sent++}
    catch(error:any){if(error?.statusCode===404||error?.statusCode===410){await supabase.from("admin_push_subscriptions").delete().eq("id",sub.id);removed++}}
  }));
  return json({sent,removed});
});
