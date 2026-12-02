// Deterministic fictional research scenario. Never ingest into a live collector.
type RawToken = {token:string;symbol:string;decimals:number;createdAt:number;creator:string;mintAuthorityActive:boolean|null;freezeAuthorityActive:boolean|null;excluded:string[]};
type RawTrade = {id:string;time:number;wallet:string;token:string;side:"buy"|"sell";amount:string;quote:string;fee:string};
type RawSnapshot = {token:string;time:number;holdings:{address:string;amount:string}[]};
export type RawFixture = {format:string;version:number;chain:string;note:string;tokens:RawToken[];trades:RawTrade[];snapshots:RawSnapshot[]};
const SYMBOLS = ["LUMEN","ORBIT","MISO","KITE","WISP","MOTE","NOVA","QUILL","PICO","MOSS","COVE","TIDE","SABLE","NIMBUS","FLUX","VOLT","PEBBLE","ECHO","FERN","DRIFT","EMBER","RUNE","GLINT","PIXEL","SPARK","ZEST","DUNE"];
const WALLETS = ["demo-alpha","demo-beta","demo-gamma","demo-delta","demo-epsilon","demo-zeta","demo-eta","demo-theta","demo-iota"];
export function researchFixture(base: RawFixture): RawFixture {
  if (base.chain !== "synthetic") throw new Error("Research fixture requires synthetic chain");
  const fixture = structuredClone(base);
  fixture.note = "SYNTHETIC research demonstration, fictional assets, addresses and trades. Not real market data.";
  const latest = Math.max(...base.trades.map(t=>t.time),...base.snapshots.map(s=>s.time));
  for (let i=0;i<SYMBOLS.length;i++) {
    const token = "DEMO-"+String(i+1).padStart(3,"0")+"-FICTIONAL";
    const creator = "demo-creator-"+(i+1);
    const age = (15+i*21+(i%4)*4)*60_000;
    const createdAt = latest-age;
    const flagged = i%7===0, unknown = i%5===3;
    fixture.tokens.push({token,symbol:"D-"+SYMBOLS[i]!,decimals:6,createdAt,creator,mintAuthorityActive:unknown?null:flagged,freezeAuthorityActive:unknown?null:i%11===5,excluded:["DEMO-POOL"]});
    const balances = new Map<string,bigint>();
    const n = 18+(i%7);
    for(let j=0;j<n;j++){
      const wallet=WALLETS[Math.floor(j/2)%WALLETS.length]!;
      const side=j%2===0?"buy":"sell";
      const amount=BigInt(1_000_000_000+((i*127+j*43)%9)*250_000_000);
      const basePrice=15_000+(i*791)%160_000;
      const cycle=((i*13+j*17)%11)-5;
      const trend=(i%3===0?j:i%3===1?-j:0)*650;
      const price=BigInt(Math.max(1_500,basePrice+cycle*900+trend));
      const held=balances.get(wallet)??0n;
      const qty=side==="sell"?(held<amount?held:amount):amount;
      if(qty===0n)continue;
      balances.set(wallet,side==="buy"?held+qty:held-qty);
      fixture.trades.push({id:token+"-"+j,time:createdAt+Math.floor((age-60_000)*(j+1)/(n+1)),wallet,token,side,amount:String(qty),quote:String(qty*price/1_000_000n),fee:"0"});
    }
    if(!unknown){
      const holdings=[{address:"DEMO-POOL",amount:"900000000000"},{address:creator,amount:String(BigInt(i%4===0?100:12)*1_000_000_000n)}];
      for(const [address,amount] of balances)if(amount>0n)holdings.push({address,amount:String(amount)});
      for(let k=0;k<12+(i%12);k++)holdings.push({address:"demo-holder-"+(k+1),amount:String(BigInt(2+(i*19+k*7)%33)*1_000_000_000n)});
      fixture.snapshots.push({token,time:latest-30_000,holdings});
    }
  }
  return fixture;
}
