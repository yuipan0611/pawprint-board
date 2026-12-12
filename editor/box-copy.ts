import { boardLocale, type Locale } from './git-copy'

export type Help = readonly [name: string, description: string]
type Actions = 'note' | 'box' | 'rename' | 'dissolve' | 'resize' | 'save' | 'link' | 'annotate'
type Copy = Record<Actions, Help> & {
  defaultName: string; name: string; colors: string; colorHelp: string; drawHint: string
  sides: readonly string[]; papers: readonly string[]
  tones: Record<'yellow' | 'green' | 'blue' | 'pink' | 'violet', string>
}

const copies: Record<Locale, Copy> = {
  en: {
    note: ['Sticky note', 'Write a single note. Double-click an empty spot to place one inside or outside a box.'],
    box: ['Card box', 'Drag a frame around cards to group them. Move the group by its title.'],
    rename: ['Rename', 'Give this group a title.'], dissolve: ['Ungroup', 'Remove the frame and its links. The cards stay in place.'],
    resize: ['Resize box', 'Drag the corner to include or release cards. Use the arrow keys for smaller adjustments.'],
    save: ['Save name', 'Apply this title to the box.'], link: ['Link', 'Drag to another card or box to connect them.'],
    annotate: ['Link or annotate', 'Drag to another card to connect it, or down to an empty spot to write a linked note.'],
    defaultName: 'Card box', name: 'Box name', colors: 'Paper colors', colorHelp: 'Apply this color to the selection.',
    drawHint: 'Drag around the cards to group them · Esc cancels', sides: ['Top', 'Right', 'Bottom', 'Left'],
    papers: ['Canary yellow','Standard pink','Recycled green','Recycled blue','Bright green','Bright pink','Bright yellow','Bright orange'],
    tones: { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', violet: 'Violet' }
  },
  'zh-Hant': {
    note: ['新增便利貼', '寫一張便條。在框內或框外的空白處按兩下，就能直接在那裡寫。'],
    box: ['框選成卡片盒', '拖出一個框，把裡面的卡片分成一組。拖動標題就能整組搬移。'],
    rename: ['改名', '替這組卡片取個名字。'], dissolve: ['解散卡片盒', '移除框和接在框上的連線，裡面的卡片留在原位。'],
    resize: ['調整卡片盒大小', '拖動角落，讓卡片加入或離開。也可以用方向鍵微調。'],
    save: ['儲存名稱', '將這個名稱套用到卡片盒。'], link: ['連線', '拖到另一張卡片或卡片盒，連起兩個項目。'],
    annotate: ['連線或寫註解', '拖到另一張卡片可以連線，往下拖到空白處可以新增有連線的便利貼。'],
    defaultName: '卡片盒', name: '卡片盒名稱', colors: '常用色', colorHelp: '將這個顏色套用到選取的項目。',
    drawHint: '拖曳框住要分組的卡片 · Esc 取消', sides: ['上','右','下','左'],
    papers: ['金絲雀黃','標準粉','再生紙綠','再生紙藍','亮綠','亮粉','亮黃','亮橙'],
    tones: { yellow: '黃', green: '草綠', blue: '藍', pink: '珊瑚紅', violet: '紫' }
  },
  'zh-Hans': {
    note: ['新增便签', '写一张便签。双击框内或框外的空白位置，就能直接在那里写。'],
    box: ['框选为卡片盒', '拖出一个框，把里面的卡片分成一组。拖动标题就能移动整组。'],
    rename: ['重命名', '给这组卡片起个名字。'], dissolve: ['解散卡片盒', '移除框和接在框上的连线，里面的卡片留在原位。'],
    resize: ['调整卡片盒大小', '拖动角落，让卡片加入或移出。也可以用方向键微调。'],
    save: ['保存名称', '将这个名称应用到卡片盒。'], link: ['连线', '拖到另一张卡片或卡片盒，连接两个项目。'],
    annotate: ['连线或写批注', '拖到另一张卡片可以连线，向下拖到空白处可以新增带连线的便签。'],
    defaultName: '卡片盒', name: '卡片盒名称', colors: '常用颜色', colorHelp: '将这个颜色应用到所选项目。',
    drawHint: '拖动框住所要分组的卡片 · Esc 取消', sides: ['上','右','下','左'],
    papers: ['金丝雀黄','标准粉','再生纸绿','再生纸蓝','亮绿','亮粉','亮黄','亮橙'],
    tones: { yellow: '黄', green: '草绿', blue: '蓝', pink: '珊瑚红', violet: '紫' }
  },
  ja: {
    note: ['付箋を追加', 'メモを1枚書きます。枠の内側や外側の空白をダブルクリックすると、その位置に追加できます。'],
    box: ['枠でまとめる', 'カードをドラッグで囲んでまとめます。タイトルをドラッグするとまとめて移動できます。'],
    rename: ['名前を変更', 'このグループに名前を付けます。'], dissolve: ['グループを解除', '枠と枠につながる線を削除します。中のカードはその場に残ります。'],
    resize: ['枠のサイズを変更', '角をドラッグしてカードを枠に入れたり外したりします。矢印キーで微調整できます。'],
    save: ['名前を保存', '入力した名前を枠に付けます。'], link: ['接続', '別のカードや枠までドラッグして線でつなぎます。'],
    annotate: ['接続・注釈', '別のカードまでドラッグして接続します。下の空白にドラッグすると注釈用の付箋を追加できます。'],
    defaultName: 'カードボックス', name: '枠の名前', colors: '用紙の色', colorHelp: '選択中の項目にこの色を適用します。',
    drawHint: 'カードをドラッグで囲んでください · Escでキャンセル', sides: ['上','右','下','左'],
    papers: ['カナリアイエロー','標準ピンク','再生紙グリーン','再生紙ブルー','ライトグリーン','ブライトピンク','ブライトイエロー','ブライトオレンジ'],
    tones: { yellow: '黄', green: '緑', blue: '青', pink: 'コーラル', violet: '紫' }
  }
}

export function boxCopy(tag?: string): Copy {
  return copies[boardLocale(tag)]
}
