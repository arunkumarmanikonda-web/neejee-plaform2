import { prisma } from '@/lib/prisma';

export function intakeCategories(categoryId?: string) {
  const visible = { active: true, hidden: false };
  return prisma.category.findMany({
    where: { ...visible, children: { none: visible }, ...(categoryId ? { id: categoryId } : {}) },
    select: { id: true, name: true, slug: true, path: true },
    orderBy: { slug: 'asc' },
  });
}
