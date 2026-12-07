type Item = {quantity:number;product:{name:string;shortName?:string|null}};

export function orderItemSummary(items:Item[]) {
  const short=items.slice(0,3).map(({quantity,product})=>{
    const name=(product.shortName?.trim() || product.name.trim()).slice(0,90);
    return quantity===1 ? name : quantity+' × '+name;
  });
  const remaining=items.slice(3).reduce((sum,item)=>sum+item.quantity,0);
  if (remaining) short.push(remaining+' more '+(remaining===1?'piece':'pieces'));
  return new Intl.ListFormat('en-IN',{style:'long',type:'conjunction'}).format(short);
}
