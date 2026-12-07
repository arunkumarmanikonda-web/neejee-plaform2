ALTER TABLE public."Product" ADD COLUMN "craftOptionGroup" uuid;
CREATE INDEX "Product_craftOptionGroup_idx" ON public."Product" ("craftOptionGroup");
