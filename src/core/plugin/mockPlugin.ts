import type {
  LyricData,
  MusicItem,
  MusicPlugin,
  PluginRuntimeContext,
  PlaylistItem,
} from '@/types/plugin';
import { resolveBundledAudioUri, resolveBundledCoverUri } from './localAudio';

export const MOCK_PLUGIN_ID = 'builtin-mock';

interface MockTrackRecord {
  item: MusicItem;
  mediaUrl: string | (() => string);
  lyric: LyricData;
}

const MOCK_TRACKS: MockTrackRecord[] = [
  {
    item: {
      id: 'mock-track-jj-01',
      pluginId: MOCK_PLUGIN_ID,
      title: '不为谁而作的歌',
      artist: '林俊杰',
      album: '和自己对话',
      coverUrl:
        resolveBundledCoverUri('buweishei') ??
        'https://picsum.photos/seed/jj-buweishei-night/600/600',
      duration: 265000,
      extra: {
        language: 'zh',
        tag: '林俊杰 · 中文原文',
        accentTint: '#16293D',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('buweishei'),
    lyric: {
      original: `[ti:不为谁而作的歌]
[ar:林俊杰]
[00:26.50]原谅我这一首 不为谁而作的歌
[00:34.00]感觉上仿佛窗外的夜色
[00:40.50]曾经有那一刻 回头竟然认不得
[00:47.50]需要 从记忆再摸索 的人
[00:54.50]和他们关心的 的地方
[01:01.00]和那些走过的 请等一等
[01:09.50]梦为努力浇了水 爱在背后往前推
[01:16.50]当我抬起头才发觉 我是不是忘了谁
[01:23.50]累到整夜不能睡 夜色哪里都是美
[01:30.50]一定有个人 他 躲过 避过 闪过 瞒过
[01:35.50]他是谁 他是谁
[01:49.50]原谅我这一首 不为谁而作的歌
[01:56.50]感觉上仿佛窗外的夜色
[02:03.50]曾经有那一刻 回头竟然认不得
[02:10.50]需要 从记忆再摸索 的人
[02:17.50]和他们关心的 的地方
[02:23.50]和那些走过的
[02:29.50]梦为努力浇了水 爱在背后往前推
[02:36.50]当我抬起头才发觉 我是不是忘了谁
[02:43.50]累到整夜不能睡 夜色哪里都是美
[02:50.00]一定有个人 他 躲过 避过 闪过 瞒过
[02:55.00]他是谁 他是谁
[03:09.00]也许在真实面对自己才不顾一切
[03:16.00]去探究当初我害怕面对
[03:24.00]梦为努力浇了水 爱在背后往前推
[03:31.00]当我抬起头才发觉 我是不是忘了谁
[03:38.00]累到整夜不能睡 夜色哪里都是美
[03:45.00]一定有个人 他 躲过 避过 闪过 瞒过
[03:49.50]他是谁 他是谁
[04:08.50]他是谁`,
    },
  },
  {
    item: {
      id: 'mock-track-en-02',
      pluginId: MOCK_PLUGIN_ID,
      title: 'Yellow',
      artist: 'Coldplay',
      album: 'Parachutes',
      coverUrl: 'https://picsum.photos/seed/coldplay-yellow-amber/600/600',
      duration: 266000,
      extra: {
        language: 'en',
        tag: 'Coldplay · 英文 + 译文',
        accentTint: '#2E2310',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('yellow'),
    lyric: {
      original: `[ti:Yellow]
[ar:Coldplay]
[al:Parachutes]
[00:33.00]Look at the stars
[00:35.80]Look how they shine for you
[00:41.60]And everything you do
[00:47.20]Yeah, they were all yellow
[00:50.20]I came along
[00:52.80]I wrote a song for you
[00:58.50]And all the things you do
[01:04.20]And it was called "Yellow"
[01:09.60]So then I took my turn
[01:15.20]Oh, what a thing to have done
[01:21.00]And it was all yellow
[01:28.80]Your skin, oh yeah, your skin and bones
[01:34.60]Turn into something beautiful
[01:40.40]And you know, you know I love you so
[01:48.00]You know I love you so
[01:52.50]
[02:13.00]I swam across
[02:15.80]I jumped across for you
[02:21.60]Oh, what a thing to do
[02:27.20]'Cause you were all yellow
[02:30.20]I drew a line
[02:32.80]I drew a line for you
[02:38.50]Oh, what a thing to do
[02:44.20]And it was all yellow
[02:51.80]And your skin, oh yeah, your skin and bones
[02:57.60]Turn into something beautiful
[03:03.40]And you know, for you I'd bleed myself dry
[03:11.00]For you I'd bleed myself dry
[03:16.00]
[03:35.20]It's true
[03:39.00]Look how they shine for you
[03:44.60]Look how they shine for you
[03:50.20]Look how they shine for...
[03:55.80]Look how they shine for you
[04:01.40]Look how they shine for you
[04:06.40]Look how they shine
[04:09.20]Look at the stars
[04:12.00]Look how they shine for you
[04:18.00]And all the things that you do`,
      translation: `[00:33.04]抬头仰望漫天星辰
[00:35.76]看它们如何为你闪耀
[00:41.64]照亮你所做的一切
[00:47.16]是啊，它们全都是温暖的黄色
[00:50.24]我循着微光而来
[00:52.76]为你写下这一首歌
[00:58.55]写下你所做的点点滴滴
[01:04.16]我将它命名为《Yellow》
[01:09.65]于是我鼓起勇气轮到我上场
[01:15.16]哦，这是多么值得铭记的事
[01:21.04]而这一切全都是温暖的黄色
[01:28.85]你的肌肤，哦是的，你的每一寸肌骨
[01:34.56]都化作了如此动人的存在
[01:40.44]你知道的，你知道我有多么爱你
[01:47.96]你知道我有多么爱你
[02:13.04]我奋力游过彼岸
[02:15.76]我为你跨越重重阻隔
[02:21.64]哦，这是多么疯狂又值得的事
[02:27.16]只因你如暖黄星光般耀眼
[02:30.24]我画下一条界线
[02:32.76]为你画下专属的界线
[02:38.54]哦，这是多么义无反顾的举动
[02:44.16]而这一切全都是温暖的黄色
[02:51.84]你的肌肤，哦是的，你的每一寸肌骨
[02:57.56]都化作了如此动人的存在
[03:03.45]你知道的，为了你我愿倾尽所有
[03:10.96]为了你我愿倾尽所有
[03:35.24]这是真的
[03:38.96]看星辰如何为你闪耀
[03:44.64]看星辰如何为你闪耀
[03:50.16]看它们如何为你闪耀……
[03:55.84]看星辰如何为你闪耀
[04:01.36]看星辰如何为你闪耀
[04:06.44]看它们如此璀璨
[04:09.16]抬头仰望漫天星辰
[04:12.04]看它们如何为你闪耀
[04:17.96]以及你所做的一切`,
    },
  },
  {
    item: {
      id: 'mock-track-jp-03',
      pluginId: MOCK_PLUGIN_ID,
      title: '愛にできることはまだあるかい',
      artist: 'RADWIMPS',
      album: '天気の子',
      coverUrl:
        resolveBundledCoverUri('ainidekiru') ??
        'https://picsum.photos/seed/radwimps-weathering-rain/600/600',
      duration: 414000,
      extra: {
        language: 'ja',
        tag: 'RADWIMPS · 日语三轨',
        accentTint: '#182A48',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('ainidekiru'),
    lyric: {
      original: `[ti:愛にできることはまだあるかい]
[ar:RADWIMPS]
[00:01.00]愛にできることはまだあるかい
[00:11.00]何も持たずに 生まれ落ちた僕
[00:18.00]永遠の隙間でのたうち回ってる
[00:25.00]諦めた者と 賢い者だけが
[00:31.50]勝者の時代に どこで息を吸う
[00:52.00]支配者も神も どこか他人顔
[00:58.50]だけど本当は 分かってるはず
[01:05.50]勇気や希望や 絆とかの魔法
[01:12.00]使い道もなく 大人は目を背ける
[01:19.00]それでもあの日の 君が今もまだ
[01:25.50]僕の全正義の ど真ん中にいる
[01:32.50]世界が背中を 向けてもまだなお
[01:39.00]立ち向かう君が 今もここにいる
[01:45.50]愛にできることはまだあるかい
[01:52.50]僕にできることはまだあるかい
[02:05.00]君がくれた勇気だから
[02:11.50]君のために使いたいんだ
[02:18.50]君と分け合った愛だから
[02:25.00]君とじゃなきゃ意味がないんだ
[02:31.50]愛にできることはまだあるかい
[02:38.00]僕にできることはまだあるかい
[03:57.50]愛にできることはまだあるかい
[04:04.50]僕にできることはまだあるかい
[05:54.50]愛の歌も 歌われ尽くした
[06:01.50]数多の映画で 語られ尽くした
[06:08.50]そんな荒野に 生まれ落ちた僕 君 それでも
[06:21.50]愛にできることはまだあるよ
[06:28.00]僕にできることはまだあるよ`,
      translation: `[00:01.04]爱能做到的事还有吗
[00:11.04]一无所有 降生于世的我
[00:17.96]在永恒的缝隙中痛苦挣扎
[00:25.04]在这个只有放弃者与聪明人
[00:31.46]才能成为胜者的时代，我要在何处呼吸
[00:52.04]支配者与神明 皆摆出一副事不关己的模样
[00:58.46]但其实心里一定都明白
[01:05.54]勇气、希望、羁绊之类的魔法
[01:11.96]早已无处可用，大人们都移开了视线
[01:19.04]即便如此，那一天的你直到如今
[01:25.46]依然站在我全部正义的正中央
[01:32.54]哪怕世界背过身去
[01:38.96]依然挺身面对的你，此刻就在这里
[01:45.54]爱能做到的事还有吗
[01:52.46]我能做到的事还有吗
[02:05.04]因为这是你给予我的勇气
[02:11.46]所以我只想为你而使用
[02:18.54]因为这是与你分享的爱
[02:24.96]如果不是和你一起就毫无意义
[02:31.54]爱能做到的事还有吗
[02:37.96]我能做到的事还有吗
[03:57.54]爱能做到的事还有吗
[04:04.46]我能做到的事还有吗
[05:54.54]爱的赞歌早已唱尽
[06:01.46]在无数电影里早已讲尽
[06:08.54]诞生在这片荒野里的我与你，即便如此
[06:21.54]爱能做到的事还有很多啊
[06:27.96]我能做到的事还有很多啊`,
      romanization: `[00:00.97]Ai ni dekiru koto wa mada aru kai
[00:10.97]Nanimo motazu ni umareochita boku
[00:18.04]Towa no sukima de notauchimawatteru
[00:24.97]Akirameta mono to kashikoi mono dake ga
[00:31.54]Shousha no jidai ni doko de iki wo suu
[00:51.97]Shihaisha mo kami mo dokoka taningao
[00:58.54]Dakedo hontou wa wakatteru hazu
[01:05.47]Yuuki ya kibou ya kizuna toka no mahou
[01:12.04]Tsukaimichi mo naku otona wa me wo somukeru
[01:18.97]Soredemo ano hi no kimi ga ima mo mada
[01:25.54]Boku no zenseigi no domannaka ni iru
[01:32.47]Sekai ga senaka wo mukete mo mada nao
[01:39.04]Tachimukau kimi ga ima mo koko ni iru
[01:45.47]Ai ni dekiru koto wa mada aru kai
[01:52.54]Boku ni dekiru koto wa mada aru kai
[02:04.97]Kimi ga kureta yuuki dakara
[02:11.54]Kimi no tame ni tsukaitain da
[02:18.47]Kimi to wakeatta ai dakara
[02:25.04]Kimi to janakya imi ga nain da
[02:31.47]Ai ni dekiru koto wa mada aru kai
[02:38.04]Boku ni dekiru koto wa mada aru kai
[03:57.47]Ai ni dekiru koto wa mada aru kai
[04:04.54]Boku ni dekiru koto wa mada aru kai
[05:54.47]Ai no uta mo utaware tsukushita
[06:01.54]Amata no eiga de katarare tsukushita
[06:08.47]Sonna kouya ni umareochita boku kimi soredemo
[06:21.47]Ai ni dekiru koto wa mada aru yo
[06:28.04]Boku ni dekiru koto wa mada aru yo`,
    },
  },
  {
    item: {
      id: 'mock-track-cn-04',
      pluginId: MOCK_PLUGIN_ID,
      title: '小步舞曲',
      artist: '陈绮贞',
      album: 'Groupies 吉他手',
      coverUrl: 'https://picsum.photos/seed/cheer-chen-minuet-sun/600/600',
      duration: 260000,
      extra: {
        language: 'zh',
        tag: '陈绮贞 · 中文原文',
        accentTint: '#2D251D',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('xiaobuwuqu'),
    lyric: {
      original: `[ti:小步舞曲]
[ar:陈绮贞]
[00:18.00]天空突然下起倾盆大雨
[00:24.00]恋人在屋檐下相偎相依
[00:31.00]移动我的脚步轻松躲雨
[00:37.50]人潮拥挤握住湿热的手心
[00:45.00]再也不愿想起不快乐的旋律
[00:52.00]呼吸这一秒的空气`,
    },
  },
  {
    item: {
      id: 'mock-track-jj-05',
      pluginId: MOCK_PLUGIN_ID,
      title: '将故事写成我们',
      artist: '林俊杰',
      album: '幸存者 · 如你',
      coverUrl:
        resolveBundledCoverUri('jianggushi') ??
        'https://picsum.photos/seed/jj-story-of-us-warm/600/600',
      duration: 335000,
      extra: {
        language: 'zh',
        tag: '林俊杰 · 中文原文',
        accentTint: '#312119',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('jianggushi'),
    lyric: {
      original: `[ti:将故事写成我们]
[ar:林俊杰]
[00:33.00]这最美的秘密 是我们都在制造巧遇
[00:40.00]谁说幸福 只是一种 远方的消息
[00:47.00]思念持续着浓郁
[00:51.00]梦甘甜下去 誓言继续 陪你累积所有回忆
[01:01.00]暖手的是热茶 暖心的是你一句话
[01:08.50]许给你一个家 再围上我的牵挂
[01:17.00]这故事开始一个人 我认真写成了我们
[01:24.00]这段缘分 没有人转身
[01:30.50]你也开始修改剧本 加重我的戏份
[01:38.00]初心单纯 给了你的吻
[01:45.50]这一生原本一个人 你坚持厮守着我们
[01:52.50]所有未来 说好了一起等
[01:59.00]青春誓言扎了根 愿望比谁都深
[02:06.00]过了门 永远是一家人
[03:00.50]这故事开始一个人 我认真写成了我们
[03:07.00]走过红尘 再也不怕冷
[03:13.50]某天离开这一座城 我去哪你都跟
[03:20.50]微笑着说 你是我的人
[03:28.50]这一生原本一个人 你坚持厮守着我们
[03:35.50]却笑声牵着手 再默认
[03:42.00]感动的眼神说愿意 走进我的人生
[03:49.50]进了门 开了灯 一家人`,
    },
  },
  {
    item: {
      id: 'mock-track-en-06',
      pluginId: MOCK_PLUGIN_ID,
      title: 'Smooth',
      artist: 'The Chainsmokers',
      album: 'Smooth',
      coverUrl: 'https://picsum.photos/seed/chainsmokers-smooth-neon/600/600',
      duration: 173000,
      extra: {
        language: 'en',
        tag: 'The Chainsmokers · 英文 + 译文',
        accentTint: '#1F1B33',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('smooth'),
    lyric: {
      original: `[ti:Smooth]
[ar:The Chainsmokers]
[00:13.50]I let the bottle talk again
[00:17.00]Said something stupid 'bout the other night
[00:21.00]Yeah, now you're dancing with your friend
[00:24.50]I guess tonight I'm working overtime
[00:28.50]Why's it so hard for you to get close to me right now?
[00:36.50]I guess I'm not as smooth as I used to be
[00:51.50]I guess I'm not as smooth as I used to be
[01:31.50]Darling, won't you please kill my jealousy
[01:34.50]Come on back to me when the night is done
[01:38.50]Apologies are free, but you know it's me
[01:41.50]Don't I always freeze when it's time for one
[01:45.00]Why's it so hard for you to get close to me right now?
[01:52.50]I guess I'm not as smooth as I used to be`,
      translation: `[00:13.54]我又一次任凭酒精替我开口
[00:16.96]说了些关于那天晚上的蠢话
[00:21.04]而此刻你正和朋友翩翩起舞
[00:24.46]看来今晚我得加倍挽回了
[00:28.54]为何此刻对你而言，靠近我变得如此艰难
[00:36.46]我想我不再像从前那样从容自若了
[00:51.54]我想我不再像从前那样游刃有余了
[01:31.54]亲爱的，能否请你平息我的嫉妒
[01:34.46]等夜色落幕时回到我身边吧
[01:38.54]道歉虽无需代价，但你知道这就是我
[01:41.46]每当该说出口时我总是不知所措
[01:45.04]为何此刻对你而言，靠近我变得如此艰难
[01:52.46]我想我不再像从前那样从容自若了`,
    },
  },
  {
    item: {
      id: 'mock-track-jj-07',
      pluginId: MOCK_PLUGIN_ID,
      title: '愿与愁',
      artist: '林俊杰',
      album: '重拾_快乐',
      coverUrl:
        resolveBundledCoverUri('yuanyuchou') ??
        'https://picsum.photos/seed/jj-yuanyuchou-mist/600/600',
      duration: 231000,
      extra: {
        language: 'zh',
        tag: '林俊杰 · 中文原文',
        accentTint: '#1B2832',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('yuanyuchou'),
    lyric: {
      original: `[ti:愿与愁]
[ar:林俊杰]
[00:16.00]尘埃落定之前 谁能看清明天
[00:24.00]把所有的愿与愁 悄悄折进信笺
[00:33.00]穿过人群喧嚣 依然听见心跳
[00:41.00]在漫长岁月里 与温柔重逢拥抱`,
    },
  },
  {
    item: {
      id: 'mock-track-jj-08',
      pluginId: MOCK_PLUGIN_ID,
      title: '孤独娱乐',
      artist: '林俊杰',
      album: '重拾_快乐',
      coverUrl:
        resolveBundledCoverUri('guduyule') ??
        'https://picsum.photos/seed/jj-guduyule-stage/600/600',
      duration: 239000,
      extra: {
        language: 'zh',
        tag: '林俊杰 · 中文原文',
        accentTint: '#251E2E',
      },
    },
    mediaUrl: () => resolveBundledAudioUri('guduyule'),
    lyric: {
      original: `[ti:孤独娱乐]
[ar:林俊杰]
[00:15.00]灯光暗下之后 谁陪自己对话
[00:23.00]把喧哗留在门外 静静听完这一首歌
[00:32.00]孤独也可以是一场不动声色的娱乐
[00:40.00]在旋律流淌里慢慢安放情绪`,
    },
  },
];

const MOCK_PLAYLISTS: Array<PlaylistItem & { trackIds: string[] }> = [
  {
    id: 'mock-pl-favorite',
    pluginId: MOCK_PLUGIN_ID,
    name: '我喜欢的音乐',
    coverUrl:
      resolveBundledCoverUri('ainidekiru') ??
      'https://picsum.photos/seed/tablet-fav-pl/500/500',
    trackCount: 8,
    category: 'favorite',
    description: '收录林俊杰 4 首、RADWIMPS、Coldplay《Yellow》、陈绮贞《小步舞曲》与 The Chainsmokers《Smooth》共 8 首实测曲目。',
    trackIds: [
      'mock-track-jj-01',
      'mock-track-en-02',
      'mock-track-jp-03',
      'mock-track-cn-04',
      'mock-track-jj-05',
      'mock-track-en-06',
      'mock-track-jj-07',
      'mock-track-jj-08',
    ],
  },
  {
    id: 'mock-pl-created',
    pluginId: MOCK_PLUGIN_ID,
    name: '林俊杰精选',
    coverUrl:
      resolveBundledCoverUri('buweishei') ??
      'https://picsum.photos/seed/tablet-jj-pl/500/500',
    trackCount: 4,
    category: 'created',
    description: '《不为谁而作的歌》《将故事写成我们》《愿与愁》《孤独娱乐》四首实测合集。',
    trackIds: [
      'mock-track-jj-01',
      'mock-track-jj-05',
      'mock-track-jj-07',
      'mock-track-jj-08',
    ],
  },
];

export function createMockPlugin(context?: PluginRuntimeContext): MusicPlugin {
  return {
    id: MOCK_PLUGIN_ID,
    name: '内置演示音源 (Mock)',
    version: '1.0.0',
    configSchema: [
      {
        key: 'apiBaseUrl',
        label: '代理服务地址（演示项）',
        type: 'url',
        placeholder: 'https://api.example.com（Mock 无需填写）',
      },
      {
        key: 'cookie',
        label: '账号 Cookie（演示项）',
        type: 'password',
        placeholder: '粘贴平台 Cookie（后续外接音源插件同构）',
      },
    ],

    async search(query: string): Promise<MusicItem[]> {
      const keyword = query.trim().toLowerCase();
      context?.log('MockPlugin search:', keyword);
      if (!keyword) {
        return MOCK_TRACKS.map((entry) => entry.item);
      }
      return MOCK_TRACKS.filter(({ item }) => {
        const haystack = [
          item.title,
          item.artist,
          item.album ?? '',
          String(item.extra?.tag ?? ''),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(keyword);
      }).map((entry) => entry.item);
    },

    async getMediaSource(item: MusicItem) {
      const found = MOCK_TRACKS.find((entry) => entry.item.id === item.id);
      if (!found) {
        throw new Error(`MockPlugin 未找到曲目音频源: ${item.id}`);
      }
      const cookie = context?.getConfigValue('cookie');
      const resolvedUrl =
        typeof found.mediaUrl === 'function' ? found.mediaUrl() : found.mediaUrl;
      return {
        url: resolvedUrl,
        headers: cookie ? { Cookie: cookie } : undefined,
      };
    },

    async getLyric(item: MusicItem): Promise<LyricData> {
      const found = MOCK_TRACKS.find((entry) => entry.item.id === item.id);
      if (!found) {
        return { isInstrumental: true };
      }
      return found.lyric;
    },

    async getUserPlaylists(): Promise<PlaylistItem[]> {
      return MOCK_PLAYLISTS.map(({ trackIds: _ignored, ...playlist }) => playlist);
    },

    async getPlaylistTracks(playlistId: string): Promise<MusicItem[]> {
      const playlist = MOCK_PLAYLISTS.find((item) => item.id === playlistId);
      if (!playlist) {
        return [];
      }
      return playlist.trackIds
        .map((id) => MOCK_TRACKS.find((entry) => entry.item.id === id)?.item)
        .filter((item): item is MusicItem => Boolean(item));
    },
  };
}
