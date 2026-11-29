export const categories = ['Müzik', 'Teknoloji', 'Sanat', 'Sahne', 'Atölye', 'Spor'];

export function seatsForPlan(plan) {
  if (!plan) return [];
  return plan.blocks.flatMap(block => Array.from({ length: block.rows }, (_, row) =>
    Array.from({ length: block.seatsPerRow }, (_, seat) => ({
      id: `${block.id}-R${row + 1}-S${seat + 1}`,
      blockId: block.id, blockName: block.name,
      row: row + 1, number: seat + 1,
    }))).flat());
}

export function blockCapacity(block) { return block.rows * block.seatsPerRow; }
