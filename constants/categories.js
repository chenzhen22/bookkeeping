// 内置支出分类 seed（与云数据库 categories 集合一致）
const BUILTIN_CATEGORIES = [
  { key: 'food',     name: '餐饮', icon: '🍜', order: 1, isBuiltin: true },
  { key: 'transport',name: '交通', icon: '🚌', order: 2, isBuiltin: true },
  { key: 'shop',     name: '购物', icon: '🛒', order: 3, isBuiltin: true },
  { key: 'house',    name: '住房', icon: '🏠', order: 4, isBuiltin: true },
  { key: 'fun',      name: '娱乐', icon: '🎮', order: 5, isBuiltin: true },
  { key: 'medical',  name: '医疗', icon: '💊', order: 6, isBuiltin: true },
  { key: 'study',    name: '学习', icon: '📚', order: 7, isBuiltin: true },
  { key: 'other',    name: '其他', icon: '📝', order: 8, isBuiltin: true },
];
module.exports = { BUILTIN_CATEGORIES };
