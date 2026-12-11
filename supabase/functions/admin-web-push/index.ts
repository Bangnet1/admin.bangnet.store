import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-admin-push-secret","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  let event:any;try{event=await req.json()}catch{return json({error:"Invalid JSON"},400)}
  if(event?.table!=="store_orders"||!["INSERT","UPDATE"].includes(event.type))return json({ignored:true});
  const url=Deno.env.get("SUPABASE_URL");
  const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}");
  const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||keys.default;
  if(!url||!serviceKey)return json({error:"Supabase service credentials unavailable"},500);
  const supabase=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const [secretResult,configResult]=await Promise.all([
    supabase.rpc("admin_push_get_webhook_secret"),
    supabase.rpc("admin_push_get_vapid_config")
  ]);
  const expectedSecret=secretResult.data;
  if(secretResult.error||!expectedSecret||req.headers.get("x-admin-push-secret")!==expectedSecret)return json({error:"Unauthorized"},401);
  if(configResult.error||!configResult.data?.publicKey||!configResult.data?.privateKey)return json({error:"VAPID configuration unavailable"},500);
  const publicKey=configResult.data.publicKey as string;
  const privateKey=configResult.data.privateKey as string;
  const subject=configResult.data.subject||"mailto:admin@bangnet.store";
  const title=typeof event.title==="string"?event.title:(event.type==="INSERT"?"Pesanan baru masuk":"Bukti pembayaran masuk");
  const body=typeof event.body==="string"?event.body:"Ada aktivitas baru pada pesanan.";
  webpush.setVapidDetails(subject,publicKey,privateKey);
  const {data:subs,error}=await supabase.from("admin_push_subscriptions").select("id,endpoint,p256dh,auth");
  if(error)return json({error:"Could not load subscriptions"},500);
  const payload=JSON.stringify({title,body,url:"/index.html#orders",tag:"bangnet-"+(event.type==="INSERT"?"new-order":"payment-proof")});
  let sent=0,removed=0,failed=0;
  await Promise.all((subs||[]).map(async sub=>{
    try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},payload);sent++}
    catch(error:any){if(error?.statusCode===404||error?.statusCode===410){await supabase.from("admin_push_subscriptions").delete().eq("id",sub.id);removed++}else failed++}
  }));
  return json({sent,removed,failed});
});
