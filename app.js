"use strict";
const $=id=>document.getElementById(id);
const PRESETS=[
 {symbol:"SOL",name:"Wrapped SOL",mint:"So11111111111111111111111111111111111111112"},
 {symbol:"USDC",name:"USD Coin",mint:"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"},
 {symbol:"BONK",name:"Bonk",mint:"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"},
 {symbol:"JUP",name:"Jupiter",mint:"JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"},
 {symbol:"WIF",name:"dogwifhat",mint:"EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"},
];
let current=null, walletAddress=null;
const cache=new Map();
const settings=()=>({
  keyType:localStorage.getItem("tailguard_key_type")||window.TAILGUARD_CONFIG.coingeckoKeyType||"public",
  apiKey:localStorage.getItem("tailguard_cg_key")||window.TAILGUARD_CONFIG.coingeckoApiKey||"",
  rpc:localStorage.getItem("tailguard_rpc")||window.TAILGUARD_CONFIG.solanaRpc
});
function cgBase(){
  const s=settings();
  if(s.keyType==="pro"&&s.apiKey) return {base:"https://pro-api.coingecko.com/api/v3/onchain",headers:{"x-cg-pro-api-key":s.apiKey}};
  if(s.keyType==="demo"&&s.apiKey) return {base:"https://api.coingecko.com/api/v3/onchain",headers:{"x-cg-demo-api-key":s.apiKey}};
  // Public GeckoTerminal API: CoinGecko's onchain data product, no key needed.
  return {base:"https://api.geckoterminal.com/api/v2",headers:{}};
}
async function fetchJSON(url,headers={}){
  const hit=cache.get(url); if(hit&&Date.now()-hit.t<60000) return hit.v;
  const r=await fetch(url,{headers:{Accept:"application/json",...headers}});
  if(!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  const v=await r.json(); cache.set(url,{t:Date.now(),v}); return v;
}
async function cg(path){const {base,headers}=cgBase();return fetchJSON(base+path,headers);}
// Public Solana RPCs vary: some block browser origins, some restrict heavy
// methods. Try the configured endpoint first, then known CORS-friendly
// fallbacks, and fail soft per-method so one restriction never kills a scan.
const RPC_FALLBACKS=["https://solana-rpc.publicnode.com","https://solana.api.pocket.network","https://api.mainnet-beta.solana.com"];
async function rpc(method,params){
  const endpoints=[...new Set([settings().rpc,...RPC_FALLBACKS])];
  let lastErr;
  for(const url of endpoints){
    try{
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
      const j=await r.json().catch(()=>null);
      if(r.ok&&j&&!j.error) return j.result;
      lastErr=new Error(j?.error?.message||`Solana RPC HTTP ${r.status}`);
    }catch(e){lastErr=e;}
  }
  throw lastErr||new Error("Solana RPC unavailable");
}
const num=v=>{const n=parseFloat(v);return Number.isFinite(n)?n:null;};
function fmtUSD(v){if(v==null)return"—";if(Math.abs(v)>=1e9)return"$"+(v/1e9).toFixed(2)+"B";if(Math.abs(v)>=1e6)return"$"+(v/1e6).toFixed(2)+"M";if(Math.abs(v)>=1e3)return"$"+(v/1e3).toFixed(1)+"K";return"$"+v.toFixed(2);}
function fmtPrice(v){if(v==null)return"—";if(v>=1)return"$"+v.toLocaleString(undefined,{maximumFractionDigits:4});if(v>=0.01)return"$"+v.toFixed(4);return"$"+v.toPrecision(3);}
function fmtPct(v){return v==null?"—":(v>0?"+":"")+v.toFixed(2)+"%";}
function ageDays(iso){return iso?(Date.now()-new Date(iso))/864e5:null;}
function fmtAge(d){if(d==null)return"—";if(d<1)return Math.max(1,Math.round(d*24))+"h";if(d<30)return d.toFixed(0)+"d";if(d<365)return (d/30).toFixed(1)+"mo";return (d/365).toFixed(1)+"y";}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600);}
const validMint=m=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m.trim());

async function analyze(mint,{withInfo=true}={}){
  mint=mint.trim();
  if(!validMint(mint)) throw new Error("That does not look like a Solana mint address (base58, 32–44 chars).");
  const [tokenRes,poolsRes]=await Promise.all([
    cg(`/networks/solana/tokens/${mint}`),
    cg(`/networks/solana/tokens/${mint}/pools?page=1`).catch(()=>({data:[]}))
  ]);
  const a=tokenRes.data.attributes, pools=(poolsRes.data||[]).map(p=>({address:p.attributes.address,name:p.attributes.name,dex:p.relationships?.dex?.data?.id||"—",price:num(p.attributes.base_token_price_usd),liquidity:num(p.attributes.reserve_in_usd),volume24:num(p.attributes.volume_usd?.h24),change24:num(p.attributes.price_change_percentage?.h24),change1h:num(p.attributes.price_change_percentage?.h1),created:p.attributes.pool_created_at,tx24:p.attributes.transactions?.h24}));
  pools.sort((x,y)=>(y.liquidity||0)-(x.liquidity||0));
  let info=null;
  if(withInfo){try{info=(await cg(`/networks/solana/tokens/${mint}/info`)).data.attributes;}catch(e){/* info is optional */}}
  // Solana mainnet state. Each call fails soft so one rate limit never kills the report.
  const [mintInfo,largest,sigs]=await Promise.allSettled([
    rpc("getAccountInfo",[mint,{encoding:"jsonParsed"}]),
    rpc("getTokenLargestAccounts",[mint]),
    rpc("getSignaturesForAddress",[mint,{limit:20}])
  ]);
  const parsed=mintInfo.status==="fulfilled"?mintInfo.value?.value?.data?.parsed?.info:null;
  // CoinGecko token-info also carries authority + holder distribution; use it
  // as a labelled fallback when a public RPC restricts a heavy method.
  const infoHolders=info?.holders||null;
  const supply=parsed?num(parsed.supply)/10**parsed.decimals:num(a.normalized_total_supply);
  let top1=null,top10=null,largestErr=null;
  if(largest.status==="fulfilled"&&supply){
    const amounts=largest.value.value.map(x=>x.uiAmount||0).sort((x,y)=>y-x);
    top1=amounts[0]/supply*100; top10=amounts.slice(0,10).reduce((s,x)=>s+x,0)/supply*100;
  } else if(largest.status==="rejected") largestErr=largest.reason.message;
  let concentrationSource=top10!=null?"Solana RPC largest accounts":null;
  if(top10==null&&infoHolders?.distribution_percentage?.top_10!=null){
    top10=num(infoHolders.distribution_percentage.top_10);
    concentrationSource="CoinGecko holder distribution";
  }
  const report={
    mint,name:a.name,symbol:a.symbol,image:a.image_url,coingeckoId:a.coingecko_coin_id,
    price:num(a.price_usd),fdv:num(a.fdv_usd),marketCap:num(a.market_cap_usd),
    liquidity:num(a.total_reserve_in_usd),volume24:num(a.volume_usd?.h24),
    decimals:parsed?.decimals??a.decimals,supply,
    // CoinGecko info encodes authority as "yes"/"no"; normalize to RPC shape.
    mintAuthority:parsed?parsed.mintAuthority:(info?.mint_authority==="yes"?"live (per CoinGecko)":info?.mint_authority==="no"?null:undefined),
    freezeAuthority:parsed?parsed.freezeAuthority:(info?.freeze_authority==="yes"?"live (per CoinGecko)":info?.freeze_authority==="no"?null:undefined),
    authoritySource:parsed?"Solana mainnet RPC":"CoinGecko token info",
    holdersCount:infoHolders?.count??null,concentrationSource,
    isHoneypot:info?.is_honeypot===true||info?.is_honeypot==="yes",developerHolding:num(info?.developer_holding_percentage),
    rpcSlot:mintInfo.status==="fulfilled"?mintInfo.value?.context?.slot:null,
    recentSigs:sigs.status==="fulfilled"?sigs.value.length:null,
    latestSigTime:sigs.status==="fulfilled"&&sigs.value[0]?.blockTime?new Date(sigs.value[0].blockTime*1000).toISOString():null,
    top1,top10,largestErr,pools,info,checkedAt:new Date().toISOString()
  };
  Object.assign(report,score(report));
  return report;
}

function score(r){
  let s=100;const reasons=[];
  const hit=(pts,title,detail)=>{s-=pts;reasons.push({pts:-pts,title,detail,kind:pts>=12?"bad":"warn"});};
  const good=(title,detail)=>reasons.push({pts:0,title,detail,kind:"good"});
  const top=r.pools[0], age=ageDays(top?.created), ch24=top?.change24, ch1=top?.change1h;
  if(r.liquidity==null) hit(15,"Liquidity unknown","CoinGecko returned no total reserve for this token.");
  else if(r.liquidity<5000) hit(35,"Extremely thin liquidity",`Only ${fmtUSD(r.liquidity)} total onchain reserve. A small sell can crater the price.`);
  else if(r.liquidity<25000) hit(25,"Thin liquidity",`${fmtUSD(r.liquidity)} total onchain reserve. Slippage and exit risk are high.`);
  else if(r.liquidity<100000) hit(15,"Modest liquidity",`${fmtUSD(r.liquidity)} total onchain reserve. Size entries carefully.`);
  else if(r.liquidity<500000) hit(7,"Liquidity is workable, not deep",`${fmtUSD(r.liquidity)} total onchain reserve across pools.`);
  else good("Deep onchain liquidity",`${fmtUSD(r.liquidity)} total reserve across Solana pools.`);
  if(r.fdv&&r.liquidity){const ratio=r.fdv/r.liquidity;
    if(ratio>200)hit(20,"FDV dwarfs liquidity",`FDV is ${ratio.toFixed(0)}x onchain liquidity. Most paper value cannot exit onchain.`);
    else if(ratio>50)hit(12,"FDV far above liquidity",`FDV is ${ratio.toFixed(0)}x onchain liquidity. Note: exchange liquidity is not counted here.`);
    else if(ratio>20)hit(6,"FDV above liquidity",`FDV is ${ratio.toFixed(0)}x onchain liquidity.`);
    else good("FDV backed by liquidity",`FDV is ${ratio.toFixed(1)}x onchain liquidity.`);}
  if(r.volume24!=null&&r.liquidity){const v=r.volume24/r.liquidity;
    if(v>5)hit(15,"Volume churn is extreme",`24h volume is ${v.toFixed(1)}x liquidity. Often wash trading or a blow-off top.`);
    else if(v>2)hit(8,"Hot volume vs liquidity",`24h volume is ${v.toFixed(1)}x liquidity. Expect violent moves.`);
    else if(v<0.02)hit(10,"Almost no trading",`24h volume is only ${(v*100).toFixed(1)}% of liquidity. You may not be able to exit.`);
    else good("Healthy turnover",`24h volume is ${v.toFixed(2)}x liquidity.`);}
  if(age!=null){if(age<1)hit(15,"Top pool is brand new",`Created ${fmtAge(age)} ago. No track record, highest rug window.`);
    else if(age<7)hit(10,"Top pool under a week old",`Created ${fmtAge(age)} ago.`);
    else if(age<30)hit(5,"Top pool under a month old",`Created ${fmtAge(age)} ago.`);
    else good("Established top pool",`Top pool has traded for ${fmtAge(age)}.`);}
  if(r.mintAuthority===undefined)hit(6,"Mint authority unread","Solana RPC did not return mint state, so supply control is unverified.");
  else if(r.mintAuthority)hit(18,"Mint authority is live","The authority can create new supply and dilute holders at any time.");
  else good("Mint authority revoked","No one can mint new supply. Verified on Solana mainnet.");
  if(r.freezeAuthority)hit(15,"Freeze authority is live","The authority can freeze token accounts, potentially trapping your balance.");
  else if(r.freezeAuthority===null)good("Freeze authority revoked","Accounts cannot be frozen by an authority. Verified on Solana mainnet.");
  if(r.isHoneypot)hit(40,"Flagged as honeypot","CoinGecko token info flags this token as a honeypot. Do not swap.");
  if(r.developerHolding!=null&&r.developerHolding>10)hit(8,"Developer holds a large share",`Developer holding is ${r.developerHolding.toFixed(1)}% per CoinGecko token info.`);
  if(r.top1!=null){
    if(r.top1>50)hit(20,"One account holds most supply",`Largest token account holds ${r.top1.toFixed(1)}% of supply.`);
    else if(r.top1>30)hit(12,"High single-account concentration",`Largest token account holds ${r.top1.toFixed(1)}% of supply.`);
    else if(r.top1>15)hit(6,"Notable concentration",`Largest token account holds ${r.top1.toFixed(1)}% of supply.`);
    else good("Supply is spread out",`Largest token account holds ${r.top1.toFixed(1)}% of supply.`);
    if(r.top10>80)hit(10,"Top 10 accounts dominate",`Top 10 token accounts hold ${r.top10.toFixed(1)}% of supply.`);
  } else if(r.top10!=null){
    if(r.top10>80)hit(15,"Top 10 holders dominate",`Top 10 holders control ${r.top10.toFixed(1)}% of supply (${r.concentrationSource}).`);
    else if(r.top10>60)hit(8,"High holder concentration",`Top 10 holders control ${r.top10.toFixed(1)}% of supply (${r.concentrationSource}).`);
    else good("Holder base looks distributed",`Top 10 holders control ${r.top10.toFixed(1)}% of supply${r.holdersCount?` across ${r.holdersCount.toLocaleString()} holders`:""} (${r.concentrationSource}).`);
  } else hit(4,"Holder concentration unavailable","Public RPCs restrict the largest-accounts call and CoinGecko returned no holder distribution. Add your own RPC in Settings for this signal.");
  const vol=Math.max(Math.abs(ch24||0),Math.abs(ch1||0)*2);
  if(vol>100)hit(15,"Extreme volatility",`Top pool moved ${fmtPct(ch24)} in 24h and ${fmtPct(ch1)} in 1h.`);
  else if(vol>50)hit(10,"High volatility",`Top pool moved ${fmtPct(ch24)} in 24h and ${fmtPct(ch1)} in 1h.`);
  else if(vol>25)hit(5,"Elevated volatility",`Top pool moved ${fmtPct(ch24)} in 24h.`);
  else if(ch24!=null)good("Calm recent price action",`Top pool moved ${fmtPct(ch24)} in 24h.`);
  s=Math.max(0,Math.min(100,Math.round(s)));
  const verdict=s>=75?"Safe-ish":s>=45?"Caution":"Avoid";
  return {score:s,verdict,reasons,poolAgeDays:age,change24:ch24,change1h:ch1};
}

function render(r){
  current=r;$("mintA").value=r.mint;
  $("tokenName").textContent=`${r.name} (${r.symbol})`;
  $("tokenMeta").textContent=r.mint;
  $("tokenAvatar").innerHTML=r.image?`<img src="${esc(r.image)}" alt="">`:esc((r.symbol||"?").slice(0,2));
  const v=$("verdict");v.textContent=r.verdict;v.className="pill "+(r.verdict==="Safe-ish"?"safe":r.verdict==="Caution"?"caution":"avoid");
  $("score").textContent=r.score;
  const arc=$("gaugeArc");arc.style.strokeDashoffset=267-(267*r.score/100);
  arc.style.stroke=r.score>=75?"var(--green)":r.score>=45?"var(--amber)":"var(--red)";
  const chCls=r.change24>=0?"pos":"neg";
  $("stats").innerHTML=[
    ["Price",fmtPrice(r.price),`<span class="${chCls}">${fmtPct(r.change24)} 24h · ${fmtPct(r.change1h)} 1h</span>`],
    ["Onchain liquidity",fmtUSD(r.liquidity),`${r.pools.length} pools returned by CoinGecko`],
    ["24h volume",fmtUSD(r.volume24),r.liquidity?`${(r.volume24/r.liquidity).toFixed(2)}x liquidity`:""],
    ["FDV / Market cap",fmtUSD(r.fdv),`Market cap ${fmtUSD(r.marketCap)}`],
  ].map(([k,val,sub])=>`<article class="card stat"><small>${k}</small><strong>${val}</strong><span>${sub}</span></article>`).join("");
  $("reasons").innerHTML=r.reasons.map(x=>`<li><span class="pts ${x.kind}">${x.pts?x.pts:"✓"}</span><span><b>${esc(x.title)}</b><small>${esc(x.detail)}</small></span></li>`).join("");
  const auth=v=>v===undefined?"unread":v===null?"✅ revoked (null)":"⚠ live: "+v;
  $("mintState").innerHTML=[
    ["Mint authority",auth(r.mintAuthority)],["Freeze authority",auth(r.freezeAuthority)],
    ["Supply",r.supply?r.supply.toLocaleString(undefined,{maximumFractionDigits:2}):"—"],
    ["Decimals",r.decimals??"—"],["CoinGecko coin id",r.coingeckoId||"not listed"],
    ["RPC slot",r.rpcSlot?.toLocaleString()||"—"],
    ["Recent signatures",r.recentSigs==null?"unavailable":`${r.recentSigs} latest checked`],
    ["Latest activity",r.latestSigTime?new Date(r.latestSigTime).toLocaleString():"—"],
  ].map(([k,val])=>`<dt>${k}</dt><dd>${esc(val)}</dd>`).join("");
  $("holders").innerHTML=r.top10==null?`<p class="muted">Unavailable this scan. Public RPCs restrict the largest-accounts call; add your own RPC in Settings. The score notes the gap instead of guessing.</p>`
    :`${r.top1!=null?`<p>Largest account <b>${r.top1.toFixed(1)}%</b> of supply</p><div class="bar"><i style="width:${Math.min(100,r.top1)}%"></i></div>`:""}
      <p>Top 10 holders <b>${r.top10.toFixed(1)}%</b> of supply${r.holdersCount?` · ${r.holdersCount.toLocaleString()} holders`:""}</p><div class="bar"><i style="width:${Math.min(100,r.top10)}%"></i></div>
      <p class="fine">Source: ${esc(r.concentrationSource||"")}. Authorities via ${esc(r.authoritySource||"")}.</p>`;
  $("pools").innerHTML=r.pools.slice(0,8).map(p=>`<tr data-pool="${esc(p.address)}"><td><b>${esc(p.name)}</b><br><small class="muted">${esc(p.address.slice(0,8))}…</small></td><td>${esc(p.dex)}</td><td>${fmtPrice(p.price)}</td><td>${fmtUSD(p.liquidity)}</td><td>${fmtUSD(p.volume24)}</td><td class="${p.change24>=0?"pos":"neg"}">${fmtPct(p.change24)}</td><td>${fmtAge(ageDays(p.created))}</td></tr>`).join("")||`<tr><td colspan="7">No pools returned.</td></tr>`;
  document.querySelectorAll("#pools tr[data-pool]").forEach(tr=>tr.onclick=()=>window.open(`https://www.geckoterminal.com/solana/pools/${tr.dataset.pool}`,"_blank"));
  $("aboutTitle").textContent=`About ${r.name}`;
  $("aboutText").textContent=r.info?.description||"No profile description returned by CoinGecko onchain token info for this mint.";
  const links=[];
  if(r.coingeckoId)links.push(`<a target="_blank" rel="noopener" href="https://www.coingecko.com/en/coins/${esc(r.coingeckoId)}">CoinGecko page</a>`);
  (r.info?.websites||[]).forEach(w=>links.push(`<a target="_blank" rel="noopener" href="${esc(w)}">Website</a>`));
  if(r.info?.twitter_handle)links.push(`<a target="_blank" rel="noopener" href="https://x.com/${esc(r.info.twitter_handle)}">X @${esc(r.info.twitter_handle)}</a>`);
  links.push(`<a target="_blank" rel="noopener" href="https://solscan.io/token/${esc(r.mint)}">Solscan</a>`);
  $("aboutLinks").innerHTML=links.join(" · ");
  updateWatchBtn();
}
async function scan(mint){
  const btn=$("scanBtn");btn.disabled=true;$("status").className="status";$("status").textContent="Scanning CoinGecko onchain + Solana mainnet…";
  try{const r=await analyze(mint);render(r);
    $("status").textContent=`Live scan complete ${new Date(r.checkedAt).toLocaleTimeString()} · ${r.name} ${fmtPrice(r.price)} · liquidity ${fmtUSD(r.liquidity)} · score ${r.score}/100 (${r.verdict}).`;
  }catch(e){$("status").className="status err";$("status").textContent="Scan failed: "+e.message+" Check the mint, or retry if a public API rate limit was hit.";}
  btn.disabled=false;
}
async function loadTrending(){
  try{
    const res=await cg("/networks/solana/trending_pools?page=1");
    $("trendBody").innerHTML=res.data.slice(0,12).map((p,i)=>{const a=p.attributes;
      const mint=(p.relationships?.base_token?.data?.id||"").replace(/^solana_/,"");
      const trades=(a.transactions?.h24?.buys||0)+(a.transactions?.h24?.sells||0);
      return `<tr data-mint="${esc(mint)}"><td>${i+1}</td><td><b>${esc(a.name)}</b><br><small class="muted">${esc(p.relationships?.dex?.data?.id||"")}</small></td><td>${fmtPrice(num(a.base_token_price_usd))}</td><td>${fmtUSD(num(a.reserve_in_usd))}</td><td>${fmtUSD(num(a.volume_usd?.h24))}</td><td class="${num(a.price_change_percentage?.h1)>=0?"pos":"neg"}">${fmtPct(num(a.price_change_percentage?.h1))}</td><td class="${num(a.price_change_percentage?.h24)>=0?"pos":"neg"}">${fmtPct(num(a.price_change_percentage?.h24))}</td><td>${trades.toLocaleString()}</td></tr>`;}).join("");
    document.querySelectorAll("#trendBody tr[data-mint]").forEach(tr=>tr.onclick=()=>{$("mint").value=tr.dataset.mint;window.scrollTo({top:0,behavior:"smooth"});scan(tr.dataset.mint);});
  }catch(e){$("trendBody").innerHTML=`<tr><td colspan="8">Trending pools unavailable: ${esc(e.message)}</td></tr>`;}
}
// Watchlist
const getWatch=()=>JSON.parse(localStorage.getItem("tailguard_watchlist")||"[]");
function renderWatch(){const w=getWatch();
  $("watchlist").innerHTML=w.length?w.map(x=>`<span class="watchItem"><a href="#" data-mint="${esc(x.mint)}">${esc(x.symbol)} · ${x.score}/100</a><button data-del="${esc(x.mint)}" title="Remove">×</button></span>`).join(""):`<p class="muted">Nothing saved yet. Scan a token and tap Watchlist.</p>`;
  document.querySelectorAll("#watchlist a").forEach(a=>a.onclick=e=>{e.preventDefault();$("mint").value=a.dataset.mint;scan(a.dataset.mint);});
  document.querySelectorAll("#watchlist [data-del]").forEach(b=>b.onclick=()=>{localStorage.setItem("tailguard_watchlist",JSON.stringify(getWatch().filter(x=>x.mint!==b.dataset.del)));renderWatch();updateWatchBtn();});
}
function updateWatchBtn(){$("watchBtn").textContent=current&&getWatch().some(x=>x.mint===current.mint)?"★ Watching":"☆ Watchlist";}
$("watchBtn").onclick=()=>{if(!current)return;let w=getWatch();
  if(w.some(x=>x.mint===current.mint))w=w.filter(x=>x.mint!==current.mint);
  else w.unshift({mint:current.mint,symbol:current.symbol,score:current.score,verdict:current.verdict,savedAt:new Date().toISOString()});
  localStorage.setItem("tailguard_watchlist",JSON.stringify(w.slice(0,30)));renderWatch();updateWatchBtn();toast("Watchlist updated");};
function reportText(r){return `🛡 TailGuard pre-swap check: ${r.name} (${r.symbol})\nMint: ${r.mint}\nScore: ${r.score}/100 — ${r.verdict} (TailGuard's own score, not CoinGecko's)\nPrice ${fmtPrice(r.price)} · Liquidity ${fmtUSD(r.liquidity)} · 24h vol ${fmtUSD(r.volume24)} · FDV ${fmtUSD(r.fdv)}\nMint authority: ${r.mintAuthority===null?"revoked":r.mintAuthority||"unread"} · Freeze authority: ${r.freezeAuthority===null?"revoked":r.freezeAuthority||"unread"}\nTop holder: ${r.top1==null?"unavailable":r.top1.toFixed(1)+"%"} · Top 10: ${r.top10==null?"unavailable":r.top10.toFixed(1)+"%"}\nTop concerns: ${r.reasons.filter(x=>x.pts).slice(0,3).map(x=>x.title).join("; ")||"none"}\nData by CoinGecko / GeckoTerminal + Solana mainnet RPC. Not financial advice.`;}
$("copyBtn").onclick=async()=>{if(!current)return;await navigator.clipboard.writeText(reportText(current));toast("Report copied");};
$("exportBtn").onclick=()=>{if(!current)return;const blob=new Blob([JSON.stringify(current,null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`tailguard-${current.symbol}-${Date.now()}.json`;a.click();URL.revokeObjectURL(a.href);};
// Compare
$("compareBtn").onclick=async()=>{
  const a=$("mintA").value.trim(),b=$("mintB").value.trim();
  $("compareStatus").className="status";$("compareStatus").textContent="Comparing live…";
  try{
    const [ra,rb]=await Promise.all([a===current?.mint?Promise.resolve(current):analyze(a),analyze(b)]);
    const card=r=>`<div class="compareCard"><h3>${esc(r.name)} (${esc(r.symbol)})</h3><div class="big">${r.score}<small style="font-size:16px;color:var(--muted)">/100 · ${r.verdict}</small></div>
      <dl class="dl"><dt>Price</dt><dd>${fmtPrice(r.price)}</dd><dt>Liquidity</dt><dd>${fmtUSD(r.liquidity)}</dd><dt>24h volume</dt><dd>${fmtUSD(r.volume24)}</dd><dt>FDV</dt><dd>${fmtUSD(r.fdv)}</dd>
      <dt>Mint authority</dt><dd>${r.mintAuthority===null?"✅ revoked":r.mintAuthority?"⚠ live":"unread"}</dd><dt>Freeze authority</dt><dd>${r.freezeAuthority===null?"✅ revoked":r.freezeAuthority?"⚠ live":"unread"}</dd>
      <dt>Top 10 holders</dt><dd>${r.top10==null?"unavailable":r.top10.toFixed(1)+"%"}</dd><dt>Top pool age</dt><dd>${fmtAge(r.poolAgeDays)}</dd></dl>
      <p class="muted">${esc(r.reasons.filter(x=>x.pts).slice(0,2).map(x=>x.title).join(" · ")||"No deductions.")}</p>
      <button class="btn" data-scan="${esc(r.mint)}">Full scan</button></div>`;
    $("compareOut").innerHTML=card(ra)+card(rb);
    document.querySelectorAll("[data-scan]").forEach(x=>x.onclick=()=>{$("mint").value=x.dataset.scan;scan(x.dataset.scan);window.scrollTo({top:0,behavior:"smooth"});});
    $("compareStatus").textContent=`${ra.symbol} ${ra.score}/100 vs ${rb.symbol} ${rb.score}/100. Higher is safer under TailGuard's rules.`;
  }catch(e){$("compareStatus").className="status err";$("compareStatus").textContent="Compare failed: "+e.message;}
};
// Phantom wallet: connect + optional message signature. No transactions, ever.
const provider=()=>window.phantom?.solana||window.solana;
$("walletBtn").onclick=async()=>{
  const p=provider();
  if(!p?.isPhantom){toast("Phantom not detected. Install phantom.app, then reload.");window.open("https://phantom.app","_blank");return;}
  try{const res=await p.connect();walletAddress=res.publicKey.toString();
    $("walletBtn").textContent=walletAddress.slice(0,4)+"…"+walletAddress.slice(-4);
    $("walletInfo").textContent="Connected: "+walletAddress+" (read-only. TailGuard never requests a transaction.)";
    $("signBtn").disabled=false;toast("Phantom connected");
  }catch(e){toast("Wallet connection declined");}
};
$("signBtn").onclick=async()=>{
  const p=provider();if(!p||!walletAddress||!current)return;
  const msg=`TailGuard proof of wallet ownership\nWallet: ${walletAddress}\nChecked mint: ${current.mint}\nScore: ${current.score}/100 (${current.verdict})\nTime: ${new Date().toISOString()}\nThis signature moves no funds.`;
  try{const signed=await p.signMessage(new TextEncoder().encode(msg),"utf8");
    const sig=btoa(String.fromCharCode(...signed.signature));
    await navigator.clipboard.writeText(msg+"\nSignature (base64): "+sig);
    toast("Signed proof copied to clipboard");
  }catch(e){toast("Signing declined");}
};
// Settings
$("settingsBtn").onclick=()=>{const s=settings();$("keyType").value=s.keyType;$("apiKey").value=s.apiKey;$("rpcUrl").value=s.rpc;$("settings").showModal();};
$("saveSettings").onclick=()=>{localStorage.setItem("tailguard_key_type",$("keyType").value);
  localStorage.setItem("tailguard_cg_key",$("apiKey").value.trim());
  localStorage.setItem("tailguard_rpc",$("rpcUrl").value.trim()||window.TAILGUARD_CONFIG.solanaRpc);
  cache.clear();toast("Settings saved locally");scan($("mint").value);loadTrending();};
// Init
$("presets").innerHTML=PRESETS.map(p=>`<button class="chip" data-mint="${p.mint}" title="${p.name}">${p.symbol}</button>`).join("");
document.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{$("mint").value=c.dataset.mint;scan(c.dataset.mint);});
$("scanBtn").onclick=()=>scan($("mint").value);
$("mint").addEventListener("keydown",e=>{if(e.key==="Enter")scan($("mint").value);});
$("refreshTrend").onclick=()=>{cache.clear();loadTrending();};
renderWatch();
scan($("mint").value);
loadTrending();
