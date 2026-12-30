// Keep the previous 500-message coverage available on demand. The normal live
// read only needs the newest 100 plus a one-row lookahead.
export const CHAT_INITIAL_LIMIT=100;
export const CHAT_MAX_LIMIT=500;
export const CHAT_PAGE_SIZE=100;
export function chatReadLimit(limit:number):number {return Math.min(CHAT_MAX_LIMIT,limit+1);}
export function chatWindow<T>(newestFirst:readonly T[],limit:number){
 return {messages:newestFirst.slice(0,limit).reverse(),hasOlder:newestFirst.length>limit};
}
export function historyPage<T>(rows:readonly T[],page:number,size=50){
 const pageCount=Math.max(1,Math.ceil(rows.length/size));
 const currentPage=Math.max(0,Math.min(page,pageCount-1));
 return {pageCount,currentPage,rows:rows.slice(currentPage*size,(currentPage+1)*size)};
}
