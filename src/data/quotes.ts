import { getResolvedLanguage } from '../i18n/runtime';
import type { ResolvedLanguage } from '../types';

// 励志名言数据

// 通用励志名言（适合深色、明亮主题）
export const generalQuotes = [
  "每一个不曾起舞的日子，都是对生命的辜负",
  "星光不问赶路人，时光不负有心人",
  "你的努力，时间会给你答案",
  "今天的努力，是明天的底气",
  "保持热爱，奔赴山海",
  "慢慢来，比较快",
  "做自己的太阳，无需凭借谁的光",
  "所有的惊艳，都来自长久的努力",
  "愿你历尽千帆，归来仍是少年",
  "不要因为走得太远，而忘记为什么出发",
  "生活明朗，万物可爱",
  "山高路远，看世界也找自己",
  "别慌，月亮也正在大海某处迷茫",
  "要善良，要勇敢，要像星星一样努力发光",
  "日子常新，未来不远",
   "风遇山止，船到岸停，万事皆有归期",
  "前路漫漫亦灿灿，往事堪堪亦澜澜",
  "平凡的日子里，藏着温柔的浪漫",
  "努力的意义，是让自己有更多选择",
  "步履不停，终会抵达想去的地方",
  "把烦恼丢在路上，把温柔留在心上",
  "生活的美好，在于不期而遇的温暖",
  "认真生活，就能找到生活藏起来的糖果",
  "慢慢来，生活总会给你想要的答案",
  "心有山海，静而无边",
  "熬过无人问津的日子，才有诗和远方",
  "允许一切发生，然后好好生活",
  "日子渺小重复，却都是幸福",
  "保持初心，奔赴下一场山海",
  "你走的每一步，都算数",
  "温柔半两，从容一生",
  "以渺小启程，以伟大结尾",
  "生活不在别处，当下即是全部",
  "抬头有星光，低头有花香",
  "慢慢来，谁还没有一个努力的过程",
   "清醒，知趣，明得失，知进退",
  "于无声处，见自己，见天地",
  "慢品人间烟火色，闲观万事岁月长",
  "独处是清欢，万事皆可安",
  "心平能愈三千疾，心静可通万事理",
  "淡然于心，从容于表",
  "不迎合，不将就，做清醒的自己",
  "岁月静好，安之若素",
  "清浅度日，安稳如常",
  "一念放下，万般自在",
  "行至水穷处，坐看云起时",
  "万物皆有裂痕，那是光照进来的地方",
  "心安即是归处，随缘便是自在",
  "在平凡中坚守，在简单中拥有",
  "追光的人，终会光芒万丈",
  "静待一树花开，盼你叶落归来",
  "把期待变低，把依赖变少，你会过得很好",
  "人生缓缓，自有答案",
  "山有顶峰，湖有彼岸，万物皆有回转",
  "觉得余味苦涩，请你相信一切终有回甘",
  "保持那一份热爱，奔赴下一场山海",
  "心若向阳，无惧悲伤",
  "眼中有光，心中有梦，脚下有路",
  "你的坚持，终将美好",
  "既然选择了远方，便只顾风雨兼程",
  "向下扎根，向上开花",
  "在黑暗中前行，在阳光下绽放",
  "生活给你压力，你就还它奇迹",
  "知足而上进，温柔而坚定",
  "满怀希望，就会所向披靡",
];

// 女生风格励志名言（适合粉色主题）
export const girlQuotes = [
  "做自己的小太阳，温暖又闪亮 ✨",
  "今天也要元气满满呀！💕",
  "慢慢变好，是给自己最好的礼物 🎀",
  "要像花儿一样，努力绽放 🌸",
  "每一天都是崭新的开始呀 🌈",
  "做个温柔且有力量的女孩 💪",
  "保持可爱，保持善良 🦄",
  "今天也要做最好的自己哦 ⭐",
  "相信自己，你超级棒！🎉",
  "生活需要仪式感，也需要小确幸 🍰",
  "做个追光的女孩，温柔且坚定 🌟",
  "愿你眼里有光，心中有爱 💖",
  "要像向日葵一样，向着阳光生长 🌻",
  "每个女孩都是独一无二的宝藏 💎",
  "今天也要笑得甜甜的呀 😊",
  "做自己的女王，无需他人定义 👑",
  "温柔的坚持，终会开花 🌺",
  "你值得世间所有的美好 🎁",
  "保持热爱，保持期待 🌙",
  "做个有趣的灵魂，活得精彩 ✨",
  "每一次努力都在为梦想铺路 🛤️",
  "要相信，好运正在路上 🍀",
  "做个温暖的人，照亮自己也照亮别人 🕯️",
  "今天也要加油鸭！💪",
  "愿你所愿，终能实现 🌠",
  "保持微笑，好事会发生 😄",
  "你的努力，岁月都看得见 📖",
  "做个勇敢的女孩，追逐梦想 🚀",
  "每一天都是新的可能 🎨",
  "相信自己，你可以的！💝",
  "不慌不忙，做个可爱的小笨蛋 🐣",
  "把温柔藏起来，留给值得的人 💌",
  "日子甜甜，好运连连 🍬",
  "做个小太阳，永远元气满满 ☀️",
  "温柔和霸气，我都要拥有 💅",
  "偶尔摆烂，永远可爱 🥰",
  "生活边角料，快乐小证据 📸",
  "解锁新一天的可爱与温柔 ✨",
  "心里藏着小星星，生活才能亮晶晶 ✨",
  "做自己的主角，不做别人的配角 🎬",
  "小小的美好，大大的满足 🧸",
  "允许自己发呆，但不许自己放弃 💫",
  "少女的征途是星辰大海，而非人间烟火 🌌",
  "把鸡毛蒜皮，换成风和日丽 🌬️",
  "可爱又迷人，努力又上进 💖",
  "今天的风很甜，我也是 🍬",
  "与自己和解，和快乐相拥 🫂",
  "做个会发光的小仙女，不卑不亢 🧚‍♀️",
  "慢慢来，美好会如约而至 🐾",
  "把情绪调成静音模式，好好生活 🎧",
  "眼里的温柔，藏着未说的浪漫 💐",
  "努力成为更好的自己，比什么都重要 📚",
  "小小的我，有大大的能量 ⚡",
  "吃好喝好，快乐不倒 🍜",
  "温柔是底色，勇敢是铠甲 🛡️",
   "做颗星星，有棱有角，还会发光 ✨",
  "爱自己，是终身浪漫的开始 💗",
  "今天的风很温柔，我也是 🌸",
  "把普通的日子过得浪漫一些 🎈",
  "做个甜妹，烦恼拜拜 🍭",
  "生活很苦，自己加糖 🍯",
  "你本身就很美，无需他人定义 🌹",
  "少发脾气，按时睡觉，多笑笑 😴",
  "万事胜意，来日可期 🎐",
  "不被定义，做最好的自己 🌊",
  "温柔且坚定，从容且自信 🦋",
  "要记得，你也是别人眼中的风景 🖼️",
  "与其互为人间，不如自成宇宙 🌌",
  "愿你可爱温柔，赤诚勇敢 🧸",
  "把烦心事丢掉，腾出地方装鲜花 💐",
  "日子清澈，抬头见喜 🎉",
  "做个闪闪发光的神经病呀 ✨",
  "生活本意是开心，不是其他 🥳",
  "保持心脏震荡，有人等你共鸣 💓",
  "真诚且热烈，温柔且上进 🔥",
];

// Short excerpts from public-domain editions. Keep source titles beside the text
// so the compact quote roller can display the quotation alone.
const englishGeneralQuotes = [
  'Our life is frittered away by detail.', // Henry David Thoreau, Walden
  'Nothing can bring you peace but yourself.', // Ralph Waldo Emerson, Self-Reliance
  'If there is no struggle, there is no progress.', // Frederick Douglass, West India Emancipation speech
  'Well done is better than well said.', // Benjamin Franklin, Poor Richard's Almanack
  'Nothing great was ever achieved without enthusiasm.', // Ralph Waldo Emerson, Circles
  'Forever is composed of nows.', // Emily Dickinson, poem 690 (Franklin numbering)
  'Nothing will come of nothing.', // William Shakespeare, King Lear
  'To thine own self be true.', // William Shakespeare, Hamlet
  'No man is an island, entire of itself.', // John Donne, Devotions upon Emergent Occasions
  'If a thing is not good for the hive, it is not good for the bee.', // Marcus Aurelius, Meditations, VI.54 (Long)
  'No great thing is created suddenly.', // Epictetus, Discourses, I.15 (Long)
  'We suffer more often in imagination than in reality.', // Seneca, Moral Letters, 13 (Gummere)
  'Lost time is never found again.', // Benjamin Franklin, The Way to Wealth
];

const englishPinkQuotes = [
  'I am no bird; and no net ensnares me.', // Charlotte Brontë, Jane Eyre
  'There is no charm equal to tenderness of heart.', // Jane Austen, Emma
  'I’m not afraid of storms, for I’m learning how to sail my ship.', // Louisa May Alcott, Little Women
  'Tomorrow is a new day with no mistakes in it yet.', // L. M. Montgomery, Anne of Green Gables
  'The best way out is always through.', // Robert Frost, A Servant to Servants
  'There is no frigate like a book.', // Emily Dickinson, poem 1286 (Franklin numbering)
  'For a dreamer is one who can only find his way by moonlight.', // Oscar Wilde, The Critic as Artist
  'Hope is the thing with feathers.', // Emily Dickinson, poem 314 (Franklin numbering)
  'The world is full of a number of things.', // Robert Louis Stevenson, Happy Thought
  'A thing of beauty is a joy for ever.', // John Keats, Endymion
  'With freedom, books, flowers, and the moon, who could not be happy?', // Oscar Wilde, De Profundis
  'Is not this a true autumn day? Just the still melancholy that I love.', // George Eliot, letter to Maria Lewis
];

export function getQuotesByTheme(theme: string, language: ResolvedLanguage = getResolvedLanguage()): string[] {
  if (language === 'en-US') return theme === 'pink' ? englishPinkQuotes : englishGeneralQuotes;
  return theme === 'pink' ? girlQuotes : generalQuotes;
}

export function getRandomQuote(theme: string, language = getResolvedLanguage()): string {
  const quotes = getQuotesByTheme(theme, language);
  return quotes[Math.floor(Math.random() * quotes.length)];
}
