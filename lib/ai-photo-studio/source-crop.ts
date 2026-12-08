import sharp from 'sharp';

export type CropBox = {left:number; top:number; width:number; height:number};

// Coordinates are basis points of the upright source image, regardless of EXIF orientation.
export function validCropBox(value:unknown):value is CropBox {
  if (!value || typeof value!=='object') return false;
  const {left,top,width,height}=value as CropBox;
  return [left,top,width,height].every(Number.isInteger) && left>=0 && top>=0 &&
    width>0 && height>0 && left+width<=10000 && top+height<=10000 &&
    (width<10000 || height<10000);
}

export async function cropOriginal(bytes:Buffer, box:CropBox) {
  if (!validCropBox(box)) throw Error('Choose a detail inside the photograph.');
  const source=sharp(bytes,{limitInputPixels:64000000});
  const {width:rawWidth,height:rawHeight,orientation}=await source.metadata();
  if (!rawWidth || !rawHeight) throw Error('The original has no readable dimensions.');
  const swap=(orientation??1)>=5;
  const w=swap?rawHeight:rawWidth, h=swap?rawWidth:rawHeight;
  const x=Math.round(box.left*w/10000), y=Math.round(box.top*h/10000);
  const width=Math.round((box.left+box.width)*w/10000)-x;
  const height=Math.round((box.top+box.height)*h/10000)-y;
  if (width<1 || height<1 || (width===w && height===h)) throw Error('Choose a visible detail within the original.');
  return source.rotate().extract({left:x,top:y,width,height})
    .resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true})
    .jpeg({quality:95,chromaSubsampling:'4:4:4'}).toBuffer();
}
