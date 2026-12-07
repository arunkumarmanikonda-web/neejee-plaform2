import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';
import { shippingLabelUrl } from '@/lib/shiprocket';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
  if(!requireRole(await getSession(),['ADMIN','SUPER_ADMIN'])) return new Response('Unauthorized',{status:401});
  if(req.headers.get('origin')!==new URL(req.url).origin) return new Response('Open the label from the order page.',{status:403});
  const {id}=await params;
  const order=await prisma.order.findFirst({where:{OR:[{id},{orderNumber:id}]},select:{shiprocketShipmentId:true,awbNumber:true}});
  if(!order?.awbNumber||!order.shiprocketShipmentId) return new Response('Assign a waybill before printing the shipping label.',{status:409});
  try {return new Response(null,{status:303,headers:{Location:await shippingLabelUrl(order.shiprocketShipmentId),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});}
  catch(e){return new Response(e instanceof Error?e.message:'Label unavailable.',{status:502});}
}
