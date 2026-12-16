/**
 * dsh-novel-craft — client half（浏览器半区 = 抽卡工作台）
 *
 * 形态（用的是 dsh 自己的公开插槽与客户端服务，未复制任何第三方插件代码）：
 * - 侧栏入口：sidebar.footer.action（id=novel-craft）→ 开/关工作台；
 * - 全屏浮层：shell.overlay（id=nv-craft）→ 抽卡工作台面板；
 * - 候选目录不再是"手填绝对路径"，而是选择器：推荐（宿主半区扫出含候选稿的目录）
 *   → 最近使用（localStorage）→ 浏览（平台目录选择器）
 *   → 手动输入（兜底）。浏览走的是 dsh 自带的目录浏览 RPC，因此改这里刷新页面即生效。
 * - 候选目录落插件配置；标注与汇总走宿主 API。
 *
 * 作者只需点「好 / 坏」，不用写评语——这是本插件自研的抽卡式校准核心。
 */
window.__ModuleLoader__.load({
  id: 'dsh-novel-craft',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { useState, useEffect, useCallback, useRef } = React

    const NS = 'dsh-novel-craft'
    // 官方 Desktop 使用 dsh-app://app；早期 file: 外壳由 dsh.internal 转发。
    const location = globalThis.location
    const hostBase = location?.protocol === 'file:' ? 'http://dsh.internal/' : location?.href ?? 'http://dsh.internal/'
    const sharedApi = new URL('/api/novel-craft/', hostBase).href
    const legacyApi = new URL('/novel-craft/api/', hostBase).href
    let apiBase
    function fetchApi(path, options) {
      // 只用读取探测旧宿主。保存请求永远只发一次，遇到鉴权失败也不绕过它。
      apiBase ??= fetch(sharedApi + 'config', { headers: { accept: 'application/json' } })
        .then((response) => {
          void response.body?.cancel().catch(() => {})
          const html = response.ok && response.headers.get('content-type')?.includes('text/html')
          return response.status === 404 || html ? legacyApi : sharedApi
        })
        .catch((error) => {
          apiBase = undefined
          throw error
        })
      return apiBase.then((base) => fetch(base + path, options))
    }

    /**
     * 0.2.0 起客户端不再提供 settingsScope 服务，工作台靠插件自己的配置接口读写。
     * 形状与 settingsScope 对齐（getSnapshot / subscribe / set），调用方不用区分两代。
     */
    function hostScope() {
      let cache = { value: {} }
      const listeners = new Set()
      const publish = () => {
        for (const fn of listeners) {
          try {
            fn()
          } catch {
            // 单个订阅者抛错不该影响其它订阅者
          }
        }
      }
      const load = async () => {
        try {
          const r = await fetchApi('config', { headers: { accept: 'application/json' } })
          if (!r.ok) return cache
          const data = await r.json()
          if (data !== null && typeof data === 'object' && data.value !== undefined) cache = data
          publish()
        } catch {
          // 宿主还没起来时静默：工作台自身的 state 请求会给出提示
        }
        return cache
      }
      return {
        getSnapshot: () => cache,
        subscribe: (fn) => {
          listeners.add(fn)
          void load()
          return () => listeners.delete(fn)
        },
        set: async (key, value) => {
          const r = await fetchApi('config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ patch: { [key]: value } }),
          })
          const data = await r.json().catch(() => null)
          if (!r.ok || data === null || data.error !== undefined) {
            throw new Error(data !== null && data.error !== undefined ? String(data.error) : 'HTTP ' + String(r.status))
          }
          if (data.value !== undefined) cache = data
          publish()
        },
      }
    }

    /** 0.1.5 用 settingsScope（客户端直连设置）；0.2.0 没有它，退回 hostScope。 */
    function settingsScopeOf(ctx) {
      const service = typeof ctx.get === 'function' ? ctx.get('settingsScope') : undefined
      return service !== undefined && service !== null ? service.bind({ namespace: NS }) : hostScope()
    }

    const zh = {
      checkUpdates: '检查更新',
      updatesWaiting: '正在查询 GitHub 和 npm…',
      updatesFailed: '暂时无法检查更新，请稍后重试。',
      updatesRetry: '重新检查',
      updatesPrivacy: '只查询公开版本信息，不上传稿件，不自动安装。',
      updatesHost: '运行中的 DSH',
      updatesInstalled: '当前插件',
      updatesLatest: '已是最新版本',
      updatesAhead: '本机版本更新，无需降级',
      updatesPartial: '部分发布源不可用，仅显示已查到的版本。',
      updatesPlugin: '插件发布版',
      updatesDsh: 'DSH 发布版（npm latest）',
      updatesAvailable: '发现新版本',
      updatesUnknown: '未识别',
      updatesUnavailable: '暂时无法查询',
      updatesTested: '此 DSH 版本已通过 Web 测试。',
      updatesDeclared: '符合 DSH 版本要求，当前平台和版本组合尚未实测。',
      updatesIncompatible: '不满足 DSH 版本要求，暂不建议升级。',
      updatesUnverified: '兼容信息不足，请先核对发行说明。',
      updatesRequires: '要求 DSH',
      updatesNode: '当前 Node.js 不满足版本要求',
      updatesNotes: '查看发行说明',
      updatesForHost: '当前插件在该 DSH 上',
      updatesForPlugin: '新版插件在当前 DSH 上',
      updatesNodeRange: 'CLI 需要 Node.js',
      updatesRC: '预发布版',
      entry: '抽卡工作台',
      title: '小说创作工作台',
      studio: '写作工作室',
      draftReader: '候选稿阅读',
      draftNav: '候选稿',
      readerPosition: '阅读进度',
      workbenchNav: '工作台导航',
      dirPlaceholder: '候选稿目录（绝对路径）',
      pickDir: '选择候选稿目录',
      pickDirTitle: '选择候选稿目录',
      pickHint: '点这里挑目录，不用记路径',
      load: '重新载入',
      close: '关闭',
      markGood: '好',
      markBad: '坏',
      clear: '取消标注',
      empty: '该目录下还没有候选稿（.txt / .md）',
      changeDir: '换个目录',
      noDir: '还没挑候选稿目录',
      loading: '载入中…',
      savedGood: '已标为「好」',
      savedBad: '已标为「坏」',
      profile: '偏好档案摘要',
      segUnit: '段',
      recent: '最近使用',
      clearRecent: '清空',
      recommended: '推荐（扫到有候选稿的目录）',
      scanning: '扫描中…',
      rescan: '重扫',
      noRecommend: '没扫到现成的候选稿目录，用下面的「浏览」自己挑',
      browse: '浏览',
      home: '主目录',
      workspace: '作品目录',
      up: '上一级',
      showHidden: '显示隐藏目录',
      hideHidden: '收起隐藏目录',
      useDir: '就用这个目录',
      manual: '⌨ 手动输入路径',
      manualHide: '收起手动输入',
      manualOk: '确定',
      noBrowse: '这个 dsh 没提供目录浏览，改用「手动输入路径」',
      systemPick: '用系统对话框选择',
      draftUnit: '篇',
      candidateTag: '候选目录',
      emptyDir: '（空）',
      truncated: '目录太多，只显示了一部分',
      dirLag: '目录已切换，但宿主还没跟上，点「↻」重载一下',
      tabCards: '抽卡',
      tabProfile: '偏好档案',
      profileTitle: '作者偏好档案',
      profileFile: '档案文件',
      updatedAt: '更新于',
      copyPath: '复制路径',
      copied: '路径已复制',
      edit: '编辑',
      save: '保存',
      cancel: '取消',
      saving: '保存中…',
      savedOk: '档案已保存',
      markedSegments: '已标注段落',
      fromFiles: '来源',
      jumpToSource: '回到这篇',
      noMarksYet: '当前目录还没有任何标注',
      editHint: '直接改这份 Markdown（规律区归你）。自动块（begin / end 之间）下次提炼会被重写。',
      pickDirFirst: '先选候选目录，才有档案可看',
      emptyDoc: '（档案是空的）',
      hostTooOld: '保存需要新版宿主半区：重启一次 dsh 后就能直接改档案',
      autoBegin: '工作台自动块 · 每次提炼重写',
      autoEnd: '工作台自动块结束',
      hostOldBanner: '宿主半区还是旧版：现在显示的是旧版原文档案。「提炼规律 / 证据摘录 / 规律档案」重启一次 dsh 后生效。',
      hostOldShort: '宿主半区待重启',
      firstRunHint: '读一遍就好：觉得好的按 G，别扭的按 B（也可以点段落右边的按钮），大部分段落不用标。标完点下面「⚗️ 提炼规律」。',
      keyHints: 'j / k 换段 · G 标好 · B 标坏 · 空格 取消 · n / p 换篇',
      removeRule: '删掉这条规律',
      truncatedHint: '这次模型输出被长度上限截断了，可能少了几条规律：换个更便宜/更快的模型，或分两批提炼。',
      distill: '提炼规律',
      distilling: '提炼中…',
      distillPending: '段待提炼',
      distillWith: '用',
      distillReview: '提炼出的规律（勾选后采纳；没勾的丢掉）',
      adoptSelected: '采纳选中',
      selectNone: '全不选',
      selectAll: '全选',
      discardCandidates: '丢弃',
      adoptedN: '已采纳',
      rulesEmpty: '还没有规律：点上面的「提炼规律」，把标注压成可复用的写法',
      rulesOnlyHint: '这份档案只放规律（写稿时读它就够）；原文证据在下面的「证据摘录」，别读进上下文。',
      evidenceSection: '证据摘录（原文）',
      evidenceUnit: '段',
      evidenceWarn: '给人回查、给提炼当输入 —— 不要读进写稿上下文',
      evidenceShow: '展开看原文',
      evidenceHide: '收起原文',
      evidenceRefresh: '更新证据摘录',
      evidenceUpdated: '证据摘录已更新',
      noPending: '没有待提炼的新标注',
      cappedHint: '原文较多，这次只送出了前',
      distillNoRoute: '没有可用的模型路由：给 dsh-novel-craft 填 distillProvider / distillModel，或把证据摘录交给你的 agent',
      lastDistill: '最近提炼',
      pendingChip: '待提炼',
      markedChip: '标注',
      hostTooOld: '保存需要新版宿主半区：重启一次 dsh 后就能直接改档案',
      tabChapters: '章节',
      tabPlot: '情节',
      tabStage: '全书',
      wProject: '作品',
      wAutoProject: '自动识别',
      wSetProject: '指定作品根',
      wNoProject: '还没认出作品目录',
      wNoProjectHint: '先在顶部选候选目录，或者把作品根直接指出来：作品根＝放着正文、设定、人物、剧情的那一层目录。',
      wBoardTitle: '章节看板',
      wBoardHint: '这本书写到哪儿了、哪一章还有没结的事，一眼看完。点章节标题进正文。',
      wChapters: '章',
      wWords: '字',
      wOpenNotes: '未处理批注',
      wStatusNone: '未写',
      wStatusDraft: '只有候选稿',
      wStatusWritten: '有正文',
      wColChapter: '章',
      wColTitle: '标题',
      wColWords: '字数',
      wColState: '状态',
      wColRounds: '轮次',
      wColMarks: '标注',
      wColNotes: '批注',
      wColPack: '写作包',
      wColScore: '评分',
      wColTension: '张力',
      wColIssues: '体检',
      wPacks: '写作包',
      wMarksShort: '标',
      wNone: '—',
      wRefresh: '刷新',
      wBack: '← 回到看板',
      wSetup: '本章设定',
      wSetupHint: '这一章要干什么：目标、必须发生、禁止发生。写作包会把它放在最前面。',
      wSetupSave: '保存本章设定',
      wSetupSaved: '已保存',
      wEditText: '改正文',
      wEditOn: '改正文',
      wEditOff: '读正文',
      wEditSave: '保存正文',
      wEditSaved: '正文已保存',
      wEditDirty: '未保存',
      wEditHint: '在这里直接改这一章的正文。保存前会先把原稿备份到 .dsh-novel-craft/正文备份/。',
      wEditEmpty: '正文不能是空的，拒绝保存',
      wEditStale: '这一章的正文在别处被改过：请点「读正文」重新载入后再改，别拿旧内容覆盖新内容',
      wEditBackup: '原稿已备份',
      wEditDiag: '禁AI腔体检',
      wEditDiagClean: '六道关全过',
      wEditDiagNone: '还没体检',
      wDiagSentence: '句式模板',
      wDiagWord: '词汇套话',
      wDiagEmotion: '情绪直给',
      wDiagPerson: '人物失真',
      wPack: '写作包',
      wPackBuild: '生成写作包',
      wPackBuildHint: '把这一章要用的东西组装成一个文件：写稿会话只读它。',
      wPackBudget: '上下文预算',
      wPackTotal: '整包',
      wPackWarnings: '提醒',
      wPackSection: '分节',
      wPackChars: '字数',
      wPackSource: '来源',
      wPackCopy: '复制全文',
      wPackCopied: '已复制到剪贴板',
      wPackPath: '文件位置',
      wNotes: '批注',
      wNotesHint: '读到哪儿不对就点那一段，按 A 留一句。批注是给你自己看的改稿清单，不会进写稿上下文。',
      wNotesEmpty: '这一章还没有批注。点一段正文，按 A 就能留。',
      wNoteAdd: '留批注',
      wNotePlaceholder: '哪里不对？（可只选标签）',
      wNoteSave: '保存批注',
      wNoteCancel: '取消',
      wNoteResolve: '改好了',
      wNoteReopen: '重新打开',
      wNoteDelete: '删除',
      wNoteJump: '跳到这一段',
      wNoteOnSeg: '第 {n} 段',
      wNoteOpen: '待处理',
      wNoteResolved: '已处理',
      wNoteIgnored: '已忽略',
      wNotesOpenCount: '待处理 {n} 条',
      wRevise: '按批注微调',
      wReviseHint: '只改被批注的段落，其余段落逐字不动——核对通过才允许写回。',
      wReviseRun: '生成微调稿',
      wReviseRunning: '模型正在改…',
      wReviseAdopt: '采纳并写回正文',
      wReviseAdopting: '正在写回…',
      wReviseAdopted: '已写回正文，原稿已备份（批注标为已处理）',
      wReviseEmpty: '模型没有改动任何段落',
      wReviseProblems: '核对发现的问题',
      wReviseModel: '模型',
      wReviseUsed: '这次带了 {n} 条批注',
      wReviseCapped: '还有 {n} 条没带上（一次最多 20 条）',
      wPlot: '情节体检',
      wPlotHint: '章节之间的节奏、主线偏移、伏笔欠账。全部是本地统计，正文不进模型上下文。',
      wPlotTension: '张力曲线',
      wPlotScore: '读者评分',
      wPlotEstimated: '虚线＝按正文估的；实线＝你手工标的',
      wPlotManual: '手工标张力',
      wPlotFindings: '问题清单',
      wPlotNone: '没有发现问题',
      wPlotRun: '重跑体检',
      wPlotRunning: '正在体检…',
      wPlotNever: '还没体检过：点「重跑体检」算一遍',
      wPlotOutlineMissing: '还没写 大纲.md：有了大纲才能查"这一章是不是跑偏了"',
      wPlotDebt: '未兑现伏笔',
      wPlotDebtNone: '没有欠着的伏笔',
      wPlotDebtRow: '第 {a} 章埋下 · 已欠 {n} 章',
      wStage: '全书阶段',
      wStageHint: '立项 → 设定 → 人物 → 大纲 → 逐章正文 → 修订 → 完本。产物缺了就提示，作者可以显式放行。',
      wStageCurrent: '当前阶段',
      wStageGate: '门禁',
      wStageArtifacts: '需要的产物',
      wStageMissing: '缺的上游输入',
      wStageGenerate: '起草本阶段产物',
      wStageGenerating: '模型正在起草…',
      wStageSave: '写入作品目录',
      wStageSaved: '已写入',
      wStageDraft: '起草结果（改完再写入）',
      wStageBlocked: '还不能进入',
      wStageOk: '这一步齐了',
      wStageNext: '设为当前阶段',
      wStageTarget: '将写入',
      wStageNoModel: '这一步要模型：确认模型路由已配置',
      wIssues: '问题',
      wError: '出错',
      wBusy: '读取中…',
      wRuleEvidence: '证据',
      wRuleEvidenceTitle: '这条规律是从哪几段来的',
      wRuleEvidenceNone: '这条规律还没有来源记录（提炼时模型没标编号，本地也没匹配上）。',
      wRuleEvidenceAuto: '推测匹配',
      wRuleEvidenceAutoHint: '模型没有按要求标编号，这是按词面相似度猜的——只作参考',
      wRuleEvidenceModel: '模型标注的来源',
      wRuleEvidenceCount: '{n} 段',
      wRuleEvidenceHint: '点规律后面的「证据」，看它当时是从哪几段原文里看出来的。原文只在这里显示，不进写稿上下文。',
      wRuleEvidencePath: '来源文件',
      wRetry: '重试',
      wStageBackfill: '这本书是在没有立项/设定/大纲的情况下写起来的？没关系：这些产物现在补也来得及，补完门禁就绿了。老书补票不是返工，是给后面的章节留一份可查的依据。',
      wStageBlockedHint: '有几步是红的：它们是"下一本书别再跳过"的检查，不是拦着你改这一本。',
      wLedger: '道具与增益台账',
      wLedgerItems: '条物品',
      wNcOpen: '开新章',
      wNcTitle: '开新章',
      wNcIntro: '先用两份短候选判断是否对味：写一个场景，选方向，读完标好/坏，再采纳你认同的规律。下次换个新场景，看看是否更合适。完整章节、合并与改稿流程也可以继续使用。',
      wNcStepSetup: '这一章要写什么',
      wNcStepDirections: '方向',
      wNcStepDraft: '写候选',
      wNcStepMerge: '合并定稿',
      wNcChapter: '章号',
      wNcUseNext: '用下一章',
      wNcHasText: '这一章已有正文',
      wNcHasCandidates: '已有候选稿',
      wNcWhat: '本章设定（会进写作包第 ① 节，也是写候选的依据）',
      wNcFromOutline: '大纲里这一章的节点',
      wNcCount: '要几个方向',
      wNcCountHint: '先比较 2 个方向；完整模式可选 2–16 个，每个方向改变一个具体叙事决策',
      wNcQuick: '快速试写：2 份短候选，每份目标约 500 字',
      wNcQuickHint: '用于比较文风，实际字数由模型决定。取消勾选可按作品设置生成完整章节。',
      wNcProfileSource: '本次偏好来源（每次生成都会重新读取）',
      wNcProfileEmpty: '还没有采纳偏好：这轮先比较写法。标注后提炼并采纳规则，再换一个新场景试写。',
      wNcNextTry: '下一次：采纳规则后，在「开新章」写一个不同场景。比较可用段落和修改时间，确认这些规则是否对你有帮助。',
      wNcExtra: '本轮额外要求（可留空）',
      wNcExtraHint: '例如：这一章必须出现当铺掌柜；不要写超过两场戏；结尾要留钩子',
      wNcThinking: '模型正在想方向…',
      wNcMakeDirections: '让模型给方向',
      wNcDirectionsHint: '这些方向就是这一批候选的"卡池"。可以改名字、改说明、去掉不想要的——勾选哪些就写哪些。',
      wNcWriteCandidates: '开始写候选',
      wNcRemakeDirections: '换一批方向',
      wNcBack: '上一步',
      wNcDrafting: '正在写',
      wNcDraftDone: '写完了',
      wNcDraftHint: '一次一篇地写，写完一篇就落盘一篇。中途可以停，已经写好的不会丢；单篇失败只影响那一篇。',
      wNcStop: '停一下',
      wNcGoCards: '去抽卡选段',
      wNcPickOne: '至少要留一个方向',
      wNcMergeHint: '下面是你在抽卡页标为 👍 的段落，按稿件顺序列出。跨稿衔接处会自动写成〔此处需过渡〕标记——工作台不会让模型替你补写。',
      wNcNoMerge: '还没有合并稿：先去抽卡标几段，再回来点「合并」',
      wNcPicks: '段选中',
      wNcGaps: '处缺口',
      wNcGapHint: '有缺口是正常的（跨稿取段本来接不上）：合并稿会把这些位置留成标记，接着用「批注式微调」一处一处处理。',
      wNcPickContent: '取用内容',
      wNcPickReason: '取用原因',
      wNcReasonPlaceholder: '为什么用这一段（会进记录）',
      wNcFinalText: '合并稿（可以直接改，改完再写进正文）',
      wNcWriteFinal: '写入正文',
      wNcWritten: '已写入正文',
      wNcRebuild: '重新合并',
      wNcRecord: '取用记录',
      wNcNoPicks: '还没有标为 👍 的段落：先去抽卡选段',
      wReviseRestored: '从磁盘读回上次生成的微调稿',
      wStageRecall: '读回上次起草',
      wStageRecalled: '已读回上次起草',
      wPlotNoData: '这本书还没有可画曲线的章节数据'
    }
    const en = {
      checkUpdates: 'Check for updates',
      updatesWaiting: 'Checking GitHub and npm…',
      updatesFailed: 'Unable to check for updates. Try again later.',
      updatesRetry: 'Check again',
      updatesPrivacy: 'Only public release data is requested. No manuscripts are sent and nothing is installed.',
      updatesHost: 'Running DSH',
      updatesInstalled: 'Installed plugin',
      updatesLatest: 'Up to date',
      updatesAhead: 'Local version is newer. No downgrade needed.',
      updatesPartial: 'Some release sources are unavailable. Showing known versions only.',
      updatesPlugin: 'Plugin release',
      updatesDsh: 'DSH release (npm latest)',
      updatesAvailable: 'New version available',
      updatesUnknown: 'Unknown',
      updatesUnavailable: 'Unavailable',
      updatesTested: 'Web tests passed on this DSH version.',
      updatesDeclared: 'Meets the DSH requirement. This platform and version combination has not been tested.',
      updatesIncompatible: 'DSH version mismatch. Hold off on upgrading.',
      updatesUnverified: 'Compatibility is unknown. Review the release notes first.',
      updatesRequires: 'Requires DSH',
      updatesNode: 'The running Node.js version does not meet the requirement',
      updatesNotes: 'Release notes',
      updatesForHost: 'Installed plugin on that DSH release',
      updatesForPlugin: 'New plugin on this DSH host',
      updatesNodeRange: 'CLI requires Node.js',
      updatesRC: 'Prerelease',
      entry: 'Gacha workbench',
      title: 'Novel Craft Workbench',
      studio: 'Writing studio',
      draftReader: 'Draft reader',
      draftNav: 'Candidate drafts',
      readerPosition: 'Reading progress',
      workbenchNav: 'Workbench navigation',
      dirPlaceholder: 'Candidate directory (absolute path)',
      pickDir: 'Choose candidate directory',
      pickDirTitle: 'Choose Candidate Directory',
      pickHint: 'Pick a folder — no path memorizing',
      load: 'Reload',
      close: 'Close',
      markGood: 'Good',
      markBad: 'Bad',
      clear: 'Clear mark',
      empty: 'No candidate drafts (.txt / .md) in this directory',
      changeDir: 'Change folder',
      noDir: 'No candidate directory yet',
      loading: 'Loading…',
      savedGood: 'Marked good',
      savedBad: 'Marked bad',
      profile: 'Profile summary',
      segUnit: 'segments',
      recent: 'Recent',
      clearRecent: 'Clear',
      recommended: 'Suggested (folders holding drafts)',
      scanning: 'Scanning…',
      rescan: 'Rescan',
      noRecommend: 'No ready-made draft folder found — browse below',
      browse: 'Browse',
      home: 'Home',
      workspace: 'Project',
      up: 'Up',
      showHidden: 'Show hidden folders',
      hideHidden: 'Hide hidden folders',
      useDir: 'Use this folder',
      manual: '⌨ Type a path',
      manualHide: 'Hide path input',
      manualOk: 'OK',
      noBrowse: 'This dsh exposes no directory browsing; type the path instead',
      systemPick: 'Use the system dialog',
      draftUnit: 'files',
      candidateTag: 'drafts',
      emptyDir: '(empty)',
      truncated: 'Too many folders — only part is shown',
      dirLag: 'Directory switched but the host has not caught up — press ↻ to reload',
      tabCards: 'Cards',
      tabProfile: 'Author profile',
      profileTitle: 'Author Profile',
      profileFile: 'Profile file',
      updatedAt: 'updated',
      copyPath: 'Copy path',
      copied: 'Path copied',
      edit: 'Edit',
      save: 'Save',
      cancel: 'Cancel',
      saving: 'Saving…',
      savedOk: 'Profile saved',
      markedSegments: 'marked segments',
      fromFiles: 'Sources',
      jumpToSource: 'Back to this draft',
      noMarksYet: 'No marks in this directory yet',
      editHint: 'Edit the Markdown directly (the rules sections are yours). The auto block between begin / end is rewritten on each distill.',
      pickDirFirst: 'Pick a candidate directory first',
      emptyDoc: '(the file is empty)',
      hostTooOld: 'Saving needs the updated host half: restart dsh once to edit the profile in-app',
      autoBegin: 'workbench block · rewritten on each distill',
      autoEnd: 'end of workbench block',
      hostOldBanner: 'The host half is still the old build: what you see is the legacy quote file. Restart dsh once to enable rules-only profiles, evidence files and distillation.',
      hostOldShort: 'restart dsh',
      firstRunHint: 'Just read: press G for a passage you like, B for one that grates (or click the buttons on the right) — most paragraphs need no mark. Then hit “Distill rules”.',
      keyHints: 'j / k move · G good · B bad · Space clear · n / p switch draft',
      removeRule: 'Remove this rule',
      truncatedHint: 'The model output hit the length cap and may be missing rules — try another model or distill in two rounds.',
      distill: 'Distill rules',
      distilling: 'Distilling…',
      distillPending: 'to distill',
      distillWith: 'via',
      distillReview: 'Distilled rules (checked ones get adopted)',
      adoptSelected: 'Adopt checked',
      selectNone: 'Uncheck all',
      selectAll: 'Check all',
      discardCandidates: 'Discard',
      adoptedN: 'adopted',
      rulesEmpty: 'No rules yet — press “Distill rules” to compress the marks into reusable guidance',
      rulesOnlyHint: 'This file holds rules only (that is all a writing session needs); raw evidence lives in the evidence file below.',
      evidenceSection: 'Evidence (raw text)',
      evidenceUnit: 'segments',
      evidenceWarn: 'for human review and distillation only — never read it into a writing context',
      evidenceShow: 'Show raw text',
      evidenceHide: 'Hide raw text',
      evidenceRefresh: 'Refresh evidence',
      evidenceUpdated: 'Evidence updated',
      noPending: 'No new marks to distill',
      cappedHint: 'Lots of raw text — only the first',
      distillNoRoute: 'No model route: set distillProvider / distillModel for dsh-novel-craft, or hand the evidence file to your agent',
      lastDistill: 'last distilled',
      pendingChip: 'pending',
      markedChip: 'marks',
      hostTooOld: 'Saving needs the updated host half: restart dsh once to edit the profile in-app',
      tabChapters: 'Chapters',
      tabPlot: 'Plot',
      tabStage: 'Book',
      wProject: 'Work',
      wAutoProject: 'auto-detected',
      wSetProject: 'Set book root',
      wNoProject: 'No book directory found yet',
      wNoProjectHint: 'Pick a draft folder at the top, or point at the book root — the folder that holds your chapters, setting, cast and summaries.',
      wBoardTitle: 'Chapter board',
      wBoardHint: 'Where the book stands and what is still open, at a glance. Click a chapter title to open the text.',
      wChapters: 'chapters',
      wWords: 'chars',
      wOpenNotes: 'open notes',
      wStatusNone: 'not started',
      wStatusDraft: 'drafts only',
      wStatusWritten: 'has text',
      wColChapter: 'Ch',
      wColTitle: 'Title',
      wColWords: 'Chars',
      wColState: 'Status',
      wColRounds: 'Rounds',
      wColMarks: 'Marks',
      wColNotes: 'Notes',
      wColPack: 'Pack',
      wColScore: 'Score',
      wColTension: 'Tension',
      wColIssues: 'Checks',
      wPacks: 'packs',
      wMarksShort: 'marked',
      wNone: '—',
      wRefresh: 'Refresh',
      wBack: '← Back to board',
      wSetup: 'Chapter brief',
      wSetupHint: 'What this chapter must do: goals, must-happen, must-not-happen. The pack puts it first.',
      wSetupSave: 'Save brief',
      wSetupSaved: 'Saved',
      wEditText: 'Edit prose',
      wEditOn: 'Edit prose',
      wEditOff: 'Read prose',
      wEditSave: 'Save prose',
      wEditSaved: 'Prose saved',
      wEditDirty: 'unsaved',
      wEditHint: 'Edit this chapter prose right here. The previous text is backed up to .dsh-novel-craft/正文备份/ before every save.',
      wEditEmpty: 'Prose cannot be empty — save refused',
      wEditStale: 'This chapter was changed elsewhere: switch back to read mode and reload, so an old copy never overwrites the new one',
      wEditBackup: 'Previous text backed up',
      wEditDiag: 'AI-tone checks',
      wEditDiagClean: 'All six checks clear',
      wEditDiagNone: 'not checked yet',
      wDiagSentence: 'Sentence template',
      wDiagWord: 'Stock phrasing',
      wDiagEmotion: 'Emotion stated',
      wDiagPerson: 'Voice drift',
      wPack: 'Writing pack',
      wPackBuild: 'Build writing pack',
      wPackBuildHint: 'Assemble everything this chapter needs into one file — the writing session reads only that.',
      wPackBudget: 'Context budget',
      wPackTotal: 'whole pack',
      wPackWarnings: 'Warnings',
      wPackSection: 'Section',
      wPackChars: 'Chars',
      wPackSource: 'Source',
      wPackCopy: 'Copy all',
      wPackCopied: 'Copied',
      wPackPath: 'File',
      wNotes: 'Notes',
      wNotesHint: 'When a passage is wrong, click it and press A. Notes are your own revision list — they never enter the writing context.',
      wNotesEmpty: 'No notes for this chapter yet. Click a paragraph and press A.',
      wNoteAdd: 'Add note',
      wNotePlaceholder: 'What is wrong? (a label alone is fine)',
      wNoteSave: 'Save note',
      wNoteCancel: 'Cancel',
      wNoteResolve: 'Fixed',
      wNoteReopen: 'Reopen',
      wNoteDelete: 'Delete',
      wNoteJump: 'Jump to paragraph',
      wNoteOnSeg: '¶{n}',
      wNoteOpen: 'open',
      wNoteResolved: 'done',
      wNoteIgnored: 'ignored',
      wNotesOpenCount: '{n} open',
      wRevise: 'Revise by notes',
      wReviseHint: 'Only annotated paragraphs are rewritten; every other paragraph stays byte-identical — verified before any write-back.',
      wReviseRun: 'Generate revision',
      wReviseRunning: 'Model is rewriting…',
      wReviseAdopt: 'Accept and write back',
      wReviseAdopting: 'Writing back…',
      wReviseAdopted: 'Written back; the original was backed up (notes marked done)',
      wReviseEmpty: 'The model changed nothing',
      wReviseProblems: 'Verification problems',
      wReviseModel: 'Model',
      wReviseUsed: '{n} notes sent',
      wReviseCapped: '{n} more not sent (20 max per run)',
      wPlot: 'Plot checks',
      wPlotHint: 'Pacing across chapters, drift from your outline, unpaid setups. All local statistics — raw text never enters a model context.',
      wPlotTension: 'Tension curve',
      wPlotScore: 'Reader score',
      wPlotEstimated: 'dashed = estimated from the text; solid = your own rating',
      wPlotManual: 'Rate tension',
      wPlotFindings: 'Findings',
      wPlotNone: 'No problems found',
      wPlotRun: 'Run checks',
      wPlotRunning: 'Running…',
      wPlotNever: 'Not checked yet: hit “Run checks”',
      wPlotOutlineMissing: 'No 大纲.md yet: an outline is what makes “drifted off plan” detectable',
      wPlotDebt: 'Unpaid setups',
      wPlotDebtNone: 'Nothing is owed',
      wPlotDebtRow: 'planted in ch.{a} · {n} chapters overdue',
      wStage: 'Book stages',
      wStageHint: 'Idea → Setting → Cast → Outline → Chapters → Revise → Finish. Missing artifacts are reported; you can still pass on explicitly.',
      wStageCurrent: 'Current stage',
      wStageGate: 'Gate',
      wStageArtifacts: 'Required artifacts',
      wStageMissing: 'Missing inputs',
      wStageGenerate: 'Draft this stage',
      wStageGenerating: 'Model is drafting…',
      wStageSave: 'Write into the book',
      wStageSaved: 'Written',
      wStageDraft: 'Draft (edit before writing)',
      wStageBlocked: 'Blocked',
      wStageOk: 'This step is complete',
      wStageNext: 'Set as current stage',
      wStageTarget: 'Will write to',
      wStageNoModel: 'This step needs a model: make sure a route is configured',
      wIssues: 'issues',
      wError: 'Error',
      wBusy: 'Loading…',
      wRuleEvidence: 'Evidence',
      wRuleEvidenceTitle: 'Which passages produced this rule',
      wRuleEvidenceNone: 'No source recorded for this rule (the model did not tag indexes, and no local match was found).',
      wRuleEvidenceAuto: 'guessed',
      wRuleEvidenceAutoHint: 'The model did not tag source indexes; this is a word-overlap guess — treat it as a hint only',
      wRuleEvidenceModel: 'Tagged by the model',
      wRuleEvidenceCount: '{n} passages',
      wRuleEvidenceHint: 'Click “Evidence” after a rule to see which passages it came from. The raw text shows up only here — it never enters the writing context.',
      wRuleEvidencePath: 'Source file',
      wRetry: 'Retry',
      wStageBackfill: 'Started this book without a brief, world bible or outline? That is fine — writing them now still counts, and the gates go green. Backfilling is not rework; it gives the later chapters something to check against.',
      wStageBlockedHint: 'Some steps are red: those checks are about not skipping them on the next book, not about blocking this one.',
      wLedger: 'Item & buff ledger',
      wLedgerItems: 'items',
      wNcOpen: 'New chapter',
      wNcTitle: 'New chapter',
      wNcIntro: 'Start with two short candidates: describe a scene, pick directions, mark passages you like or dislike, and adopt the rules you agree with. Try a different scene next time to judge the result. Full chapters, merging and revision remain available.',
      wNcStepSetup: 'What this chapter does',
      wNcStepDirections: 'Directions',
      wNcStepDraft: 'Draft',
      wNcStepMerge: 'Merge',
      wNcChapter: 'Chapter',
      wNcUseNext: 'Use next',
      wNcHasText: 'This chapter already has text',
      wNcHasCandidates: 'candidates exist',
      wNcWhat: 'Chapter brief (becomes section ① of the pack, and the basis for drafting)',
      wNcFromOutline: 'Outline node for this chapter',
      wNcCount: 'How many directions',
      wNcCountHint: 'Start with 2 directions; full mode allows 2–16, each changing a concrete narrative decision',
      wNcQuick: 'Quick trial: 2 short candidates, targeting about 500 Chinese characters each',
      wNcQuickHint: 'Compare the style; actual length depends on the model. Uncheck to draft full chapters using the book settings.',
      wNcProfileSource: 'Preference source (read again for every generation)',
      wNcProfileEmpty: 'No preferences adopted yet. Compare drafts, mark passages and adopt rules, then try a different scene.',
      wNcNextTry: 'Next time: after adopting rules, use New chapter for a different scene. Compare usable passages and editing time to judge whether the rules help you.',
      wNcExtra: 'Extra requirements for this round (optional)',
      wNcExtraHint: 'e.g. the pawnshop owner must appear; keep it to two scenes; end on a hook',
      wNcThinking: 'Model is thinking…',
      wNcMakeDirections: 'Ask the model for directions',
      wNcDirectionsHint: 'These directions are the card pool for this batch. Rename, rewrite or delete any of them — only the ticked ones get written.',
      wNcWriteCandidates: 'Write the candidates',
      wNcRemakeDirections: 'Another batch',
      wNcBack: 'Back',
      wNcDrafting: 'Writing',
      wNcDraftDone: 'Done',
      wNcDraftHint: 'One at a time, saved the moment each finishes. You can stop midway; finished ones are kept, and a failure only affects that one piece.',
      wNcStop: 'Stop',
      wNcGoCards: 'Go pick passages',
      wNcPickOne: 'Keep at least one direction',
      wNcMergeHint: 'Below are the passages you marked 👍 in the gacha view, in manuscript order. Seams between different candidates become 〔needs transition〕 markers — the workbench will not let a model write those for you.',
      wNcNoMerge: 'No merged draft yet: mark some passages first, then merge',
      wNcPicks: 'passages',
      wNcGaps: 'seams',
      wNcGapHint: 'Seams are expected — passages taken from different candidates do not join by themselves. They stay as markers, and you handle them with note-driven revision.',
      wNcPickContent: 'Content',
      wNcPickReason: 'Why this one',
      wNcReasonPlaceholder: 'why this passage (goes into the record)',
      wNcFinalText: 'Merged draft (edit freely before writing it in)',
      wNcWriteFinal: 'Write into the manuscript',
      wNcWritten: 'Written into the manuscript',
      wNcRebuild: 'Merge again',
      wNcRecord: 'Pick record',
      wNcNoPicks: 'Nothing is marked 👍 yet: go pick passages first',
      wReviseRestored: 'restored from the last generated revision',
      wStageRecall: 'Recall last draft',
      wStageRecalled: 'Recalled last draft',
      wPlotNoData: 'No chapter data to plot yet'
    }

    // ── 目录选择器的小工具：路径显示、最近使用（localStorage） ─────────────
    const RECENT_KEY = 'dsh-novel-craft.recent-dirs'
    const MAX_RECENT = 8
    /** 目录名像"候选稿"的，在浏览列表里打标——作者一眼认得出卡池在哪。 */
    const CANDIDATE_HINT = /候选|抽卡|对比|三版|重写|代理稿|定稿|草稿|candidate|draft|variant/i

    const shortPath = (path, limit) => {
      if (typeof path !== 'string' || path === '') return ''
      path = path.replace(/\\/g, '/')
      const max = limit === undefined ? 46 : limit
      if (path.length <= max) return path
      const parts = path.replace(/\/+$/, '').split('/').filter((s) => s !== '')
      return '…/' + parts.slice(-3).join('/')
    }
    /** 候选文件的短标签：末两段（`第8章-A-保守精修.txt` → `A · 保守精修`），完整名留在 tooltip。 */
    const candidateLabel = (file) => {
      const base = String(file).replace(/\.[^.]+$/, '')
      const parts = base.split(/[-–—_\s]+/).filter((part) => part !== '')
      if (parts.length <= 1) return base
      return parts.slice(-2).join(' · ')
    }
    /**
     * 一批候选的短标签：先剥掉所有文件共有的前缀（同目录里 `第9章-` 是纯噪音），
     * 再取末两段。所以 `第9章-A/第9章-B` → `A` / `B`，`第8章-A-保守精修` → `A · 保守精修`。
     */
    const candidateLabels = (files) => {
      const tokenLists = files.map((file) =>
        String(file)
          .replace(/\.[^.]+$/, '')
          .split(/[-–—_\s]+/)
          .filter((part) => part !== ''),
      )
      let common = 0
      if (tokenLists.length > 1) {
        while (tokenLists.every((tokens) => tokens.length > common + 1 && tokens[common] === tokenLists[0][common])) common += 1
      }
      return files.map((file, i) => {
        const rest = tokenLists[i].slice(common)
        const tokens = rest.length > 0 ? rest : tokenLists[i]
        const label = tokens.slice(-2).join(' · ')
        return label === '' ? String(file).replace(/\.[^.]+$/, '') : label
      })
    }
    /** 正文长度（按字算，空白不计）：作者是按字数判断篇幅的。 */
    const charCount = (text) => String(text).replace(/\s/g, '').length
    const formatChars = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k字' : n + '字')
    /** 键盘流：读稿时手不用离开键盘。返回动作名或 null。 */
    const keyToAction = (key) => {
      switch (key) {
        case 'j':
        case 'J':
        case 'ArrowDown':
          return 'next'
        case 'k':
        case 'K':
        case 'ArrowUp':
          return 'prev'
        case 'g':
        case 'G':
          return 'good'
        case 'b':
        case 'B':
          return 'bad'
        case ' ':
        case 'Spacebar':
          return 'clear'
        case 'n':
        case 'N':
          return 'nextFile'
        case 'p':
        case 'P':
          return 'prevFile'
        default:
          return null
      }
    }
    /** 焦点在输入类控件里时，快捷键让位给打字。 */
    const isTypingTarget = (target) => {
      if (target === null || target === undefined || typeof target !== 'object') return false
      const tag = typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
      return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable === true
    }
    const formatBytes = (n) => {
      const size = typeof n === 'number' && n > 0 ? n : 0
      if (size < 1024) return size + ' B'
      if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
      return (size / 1024 / 1024).toFixed(1) + ' MB'
    }
    const baseNameOf = (path) => {
      if (typeof path !== 'string') return ''
      const trimmed = path.replace(/\\/g, '/').replace(/\/+$/, '')
      const cut = trimmed.lastIndexOf('/')
      return cut === -1 ? trimmed : trimmed.slice(cut + 1)
    }
    const readRecents = () => {
      try {
        const raw = window.localStorage.getItem(RECENT_KEY)
        const parsed = raw === null ? [] : JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x !== '').slice(0, MAX_RECENT) : []
      } catch {
        return []
      }
    }
    const rememberDir = (path) => {
      const next = [path].concat(readRecents().filter((x) => x !== path)).slice(0, MAX_RECENT)
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {
        // 隐私模式/存储被禁：最近使用降级为本次会话内有效
      }
      return next
    }
    /** discover 的响应可能是 SPA 的 HTML（旧宿主半区），一律收敛成数组。 */
    const dirsFromDiscover = (data) => (data !== null && typeof data === 'object' && Array.isArray(data.dirs) ? data.dirs : [])

    // 偏好档案的自动块标记（与宿主半区同名常量）：块内会被汇总重写，块外是作者手写
    const AUTO_BEGIN = '<!-- dsh-novel-craft:auto:begin -->'
    const AUTO_END = '<!-- dsh-novel-craft:auto:end -->'

    /** 行内 **粗体** 与 `代码`：档案是 Markdown，但只用得上这两档。 */
    const inlineEls = (text, keyPrefix) => {
      const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((part) => part !== '')
      if (parts.length <= 1) return text
      return parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return React.createElement('strong', { key: keyPrefix + '-' + i }, part.slice(2, -2))
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return React.createElement(
            'code',
            {
              key: keyPrefix + '-' + i,
              style: {
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 12,
                background: 'rgba(127,127,127,0.14)',
                padding: '1px 4px',
                borderRadius: 4,
              },
            },
            part.slice(1, -1),
          )
        }
        return part
      })
    }

    /**
     * 把档案 Markdown 渲染成可读的块：标题 / 引用（=证据卡）/ 列表 / 分隔线。
     * 不做完整 Markdown 解析——档案是工作台生成的，只有这几档结构。
     */
    function renderProfileDoc(text, t, options) {
      const lines = String(typeof text === 'string' ? text : '')
        .replace(/\r\n/g, '\n')
        .split('\n')
      const out = []
      let quote = []
      let seq = 0
      let insideAuto = false // 自动块里的账目行不是规律，不给删
      const flushQuote = () => {
        if (quote.length === 0) return
        seq += 1
        out.push(
          React.createElement(
            'div',
            {
              key: 'q' + seq,
              style: {
                borderLeft: '3px solid ' + C.accent,
                background: 'rgba(10,132,255,0.05)',
                borderRadius: '0 8px 8px 0',
                padding: '9px 13px',
                margin: '8px 0',
                fontSize: 14,
                lineHeight: 1.85,
                whiteSpace: 'pre-wrap',
              },
            },
            quote.join('\n\n'),
          ),
        )
        quote = []
      }
      const marker = (key, label) =>
        React.createElement(
          'div',
          { key, style: { display: 'flex', alignItems: 'center', gap: 8, margin: '18px 0 8px', color: C.sub, fontSize: 11 } },
          React.createElement('div', { style: { flex: 1, borderTop: '1px dashed ' + C.border } }),
          React.createElement('span', { style: { whiteSpace: 'nowrap' } }, label),
          React.createElement('div', { style: { flex: 1, borderTop: '1px dashed ' + C.border } }),
        )

      for (const raw of lines) {
        seq += 1
        const key = 'p' + seq
        const line = raw.replace(/\s+$/, '')
        if (line.startsWith('> ') || line === '>') {
          quote.push(line === '>' ? '' : line.slice(2))
          continue
        }
        flushQuote()
        if (line === '') continue
        if (line === AUTO_BEGIN) {
          insideAuto = true
          out.push(marker(key, t('autoBegin')))
          continue
        }
        if (line === AUTO_END) {
          insideAuto = false
          out.push(marker(key, t('autoEnd')))
          continue
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading !== null) {
          const level = heading[1].length
          const content = heading[2]
          const tone =
            /好用|选中|喜欢|已验证/.test(content) ? C.ok : /别再用|否决|避免|不喜欢/.test(content) ? C.danger : C.text
          const sizes = { 1: 19, 2: 16, 3: 14, 4: 13, 5: 12.5, 6: 12.5 }
          out.push(
            React.createElement(
              'div',
              {
                key,
                style: {
                  fontSize: sizes[level],
                  fontWeight: 700,
                  color: tone,
                  margin: level <= 2 ? '18px 0 6px' : '14px 0 4px',
                  borderTop: level === 2 ? '1px solid ' + C.border : 'none',
                  paddingTop: level === 2 ? 12 : 0,
                },
              },
              inlineEls(content, key),
            ),
          )
          continue
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
          out.push(
            React.createElement('hr', { key, style: { border: 'none', borderTop: '1px solid ' + C.border, margin: '16px 0' } }),
          )
          continue
        }
        const item = /^[-*]\s+(.*)$/.exec(line)
        if (item !== null) {
          // 规律条目：作者可以一条一条否决，不必去改整份 Markdown
          const removable =
            insideAuto !== true &&
            options !== undefined &&
            options !== null &&
            typeof options.onRemoveRule === 'function'
          // 规律 → 证据：这条规律当时是从哪几段原文里看出来的（模型标的，或是本地推测）
          const ruleText = item[1].trim()
          const prov =
            options !== undefined && options !== null && options.evidence !== undefined && options.evidence !== null
              ? options.evidence[ruleText]
              : undefined
          const expanded = options !== undefined && options !== null && options.expandedRule === ruleText
          out.push(
            React.createElement(
              'div',
              { key, style: { margin: '4px 0' } },
              React.createElement(
                'div',
                { style: { display: 'flex', gap: 8, fontSize: 13.5, lineHeight: 1.8, alignItems: 'flex-start' } },
                React.createElement('span', { style: { color: C.sub, flexShrink: 0 } }, '•'),
                React.createElement('span', { style: { flex: 1, minWidth: 0 } }, inlineEls(item[1], key)),
                prov !== undefined && typeof options.onEvidenceRule === 'function'
                  ? React.createElement(
                      'button',
                      {
                        onClick: () => options.onEvidenceRule(expanded ? '' : ruleText),
                        title: t('wRuleEvidenceTitle'),
                        style: {
                          flexShrink: 0,
                          border: '1px solid ' + (prov.by === 'model' ? C.border : TONE.warn + '55'),
                          background: 'transparent',
                          color: prov.by === 'model' ? C.sub : TONE.warn,
                          cursor: 'pointer',
                          fontSize: 11,
                          padding: '0 6px',
                          borderRadius: 999,
                          lineHeight: '17px',
                        },
                      },
                      '🔍 ' + t('wRuleEvidence') + (prov.marks.length === 0 ? '' : ' ' + String(prov.marks.length)),
                    )
                  : null,
                removable
                ? React.createElement(
                    'button',
                    {
                      onClick: () => options.onRemoveRule(item[1]),
                      title: t('removeRule'),
                      style: {
                        flexShrink: 0,
                        border: 'none',
                        background: 'transparent',
                        color: C.sub,
                        cursor: 'pointer',
                        fontSize: 12,
                        padding: '0 2px',
                        lineHeight: 1.6,
                      },
                    },
                    '✕',
                  )
                : null,
              ),
              expanded && prov !== undefined
                ? React.createElement(
                    'div',
                    {
                      style: {
                        margin: '2px 0 6px 16px',
                        padding: '7px 9px',
                        border: '1px solid ' + C.border,
                        borderLeft: '3px solid ' + (prov.by === 'model' ? C.accent : TONE.warn),
                        borderRadius: 8,
                        background: C.card,
                      },
                    },
                    React.createElement(
                      'div',
                      { style: { fontSize: 11.5, color: C.sub, marginBottom: 4 } },
                      prov.by === 'model'
                        ? t('wRuleEvidenceModel')
                        : t('wRuleEvidenceAuto') + '（' + String(prov.score === null ? '' : prov.score) + '）· ' + t('wRuleEvidenceAutoHint'),
                    ),
                    prov.marks.length === 0
                      ? React.createElement('div', { style: { fontSize: 12, color: C.sub } }, t('wRuleEvidenceNone'))
                      : React.createElement(
                          'div',
                          null,
                          ...(Array.isArray(prov.marks) ? prov.marks : []).map((m, mi) =>
                            React.createElement(
                              'div',
                              { key: 'm' + String(mi), style: { fontSize: 12.5, lineHeight: 1.8, marginBottom: 4 } },
                              React.createElement(
                                'span',
                                { style: { color: m.mark === 'bad' ? TONE.error : TONE.ok, marginRight: 4 } },
                                (m.mark === 'bad' ? '👎 ' : '👍 ') + String(m.file) + ' · 第' + String(m.index + 1) + '段',
                              ),
                              React.createElement('div', { style: { color: C.sub } }, '「' + String(m.text) + '」'),
                            ),
                          ),
                        ),
                  )
                : null,
            ),
          )
          continue
        }
        out.push(
          React.createElement('p', { key, style: { margin: '8px 0', fontSize: 13.5, lineHeight: 1.8 } }, inlineEls(line, key)),
        )
      }
      flushQuote()
      return out
    }

    // ── 工作台开关：模块级共享给两端注册点 ───────────────────────────────
    const listeners = new Set()
    let openState = false
    const setOpen = (v) => {
      openState = v
      for (const fn of listeners) fn(v)
    }
    const useOpen = () => {
      const [v, setV] = useState(openState)
      useEffect(() => {
        const fn = (nv) => setV(nv)
        listeners.add(fn)
        return () => listeners.delete(fn)
      }, [])
      return v
    }

    const C = {
      bg: 'var(--nc-canvas, #f3f2ec)',
      card: 'var(--nc-surface, #fffefa)',
      text: 'var(--nc-ink, #263a35)',
      sub: 'var(--nc-muted, #596c66)',
      border: 'var(--nc-line, #dce1d9)',
      accent: '#297364',
      ok: '#288257',
      danger: '#c7483d',
    }

    // Keep selectors inside the workbench: the DSH shell and other plugins share this document.
    const WORKBENCH_CSS = `
      .nc-ui {
        --nc-canvas: var(--dsw-alias-bg-layer-1, var(--dsh-alias-bg, var(--nc-bg, #f3f2ec)));
        --nc-surface: var(--dsw-alias-bg-base, var(--dsh-alias-bg-elevated, var(--nc-card, #fffefa)));
        --nc-ink: var(--dsw-alias-label-primary, var(--dsh-alias-text, var(--nc-text, #263a35)));
        --nc-muted: var(--dsw-alias-label-secondary, var(--dsh-alias-text-secondary, var(--nc-sub, #596c66)));
        --nc-line: var(--dsw-alias-border-l2, var(--dsh-alias-border, var(--nc-border, #dce1d9)));
        --nc-focus: var(--dsw-alias-label-primary, var(--dsh-alias-text, var(--nc-accent, #297364)));
        --nc-picked: color-mix(in srgb, var(--nc-accent, #297364) 17%, var(--nc-surface));
        --nc-rejected: color-mix(in srgb, var(--nc-error, #c7483d) 17%, var(--nc-surface));
        font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
        color: var(--nc-ink);
      }
      @media (prefers-color-scheme: dark) {
        .nc-ui {
          --nc-bg: #1b2522;
          --nc-card: #222e2a;
          --nc-text: #edf4ef;
          --nc-sub: #a7bdb4;
          --nc-border: #3d5149;
          --nc-accent: #80d2b6;
          --nc-error: #f5a8a0;
        }
      }
      .nc-ui button:focus-visible, .nc-ui input:focus-visible, .nc-ui textarea:focus-visible {
        outline: 2px solid var(--nc-focus);
        outline-offset: 1px;
      }
      .nc-ui button:disabled { cursor: not-allowed !important; }
      .nc-ui.nc-overlay {
        position: fixed;
        inset: 0;
        z-index: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        padding: clamp(8px, 3.5vw, 32px);
        background: rgb(13 25 21 / .57);
        backdrop-filter: blur(5px);
      }
      .nc-ui .nc-shell {
        display: flex;
        flex-direction: column;
        width: min(1100px, 100%);
        height: min(820px, 100%);
        min-width: 0;
        overflow: hidden;
        box-sizing: border-box;
        border: 1px solid var(--nc-line);
        border-radius: 19px;
        background: var(--nc-canvas);
        box-shadow: 0 25px 90px rgb(7 22 16 / .40);
      }
      .nc-ui .nc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px 24px;
        flex-wrap: wrap;
        flex: 0 0 auto;
        padding: 17px clamp(14px, 3vw, 28px);
        background: var(--nc-surface);
      }
      .nc-ui .nc-brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
      .nc-ui .nc-brand-mark {
        flex: none;
        width: 42px;
        height: 42px;
        box-sizing: border-box;
        padding: 10px;
        border-radius: 12px;
        background: #297364;
        color: #fff;
      }
      .nc-ui .nc-kicker { color: var(--nc-muted); font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
      .nc-ui .nc-title { margin: 1px 0 0; font-size: 21px; line-height: 1.25; letter-spacing: -.02em; font-weight: 750; }
      .nc-ui .nc-header-actions { display: flex; gap: 7px; flex: 1 1 270px; justify-content: flex-end; min-width: 0; }
      .nc-ui .nc-update-button { flex: none; white-space: nowrap; }
      .nc-ui .nc-updates {
        box-sizing: border-box;
        margin: auto;
        width: min(430px, calc(100vw - 32px));
        max-height: 85vh;
        overflow: auto;
        overflow-wrap: anywhere;
        padding: 20px;
        color: var(--nc-ink);
        background: var(--nc-surface);
        border: 1px solid var(--nc-line);
        border-radius: 16px;
        font: inherit;
        box-shadow: 0 20px 70px rgb(7 22 16 / .3);
      }
      .nc-ui .nc-updates::backdrop { background: rgb(13 25 21 / .48); }
      .nc-ui .nc-updates h2 { font-size: 17px; line-height: 1.4; margin: 0 0 12px; }
      .nc-ui .nc-updates section { margin-top: 12px; border-top: 1px solid var(--nc-line); padding-top: 12px; }
      .nc-ui .nc-updates p { margin: 5px 0; font-size: 13px; }
      .nc-ui .nc-updates small { color: var(--nc-muted); }
      .nc-ui .nc-updates a { color: var(--nc-accent, #297364); text-decoration: underline; }
      .nc-ui .nc-updates footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
      .nc-ui .nc-folder { max-width: 440px; }
      .nc-ui .nc-icon-button { flex: none; min-width: 34px; }
      .nc-ui .nc-nav, .nc-ui .nc-drafts {
        display: flex;
        flex: 0 0 auto;
        overflow-x: auto;
        scrollbar-width: thin;
        background: var(--nc-surface);
        border-bottom: 1px solid var(--nc-line);
      }
      .nc-ui .nc-nav { gap: 5px; padding: 0 clamp(10px, 3vw, 28px) 9px; }
      .nc-ui .nc-nav button {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: none;
        border: 1px solid transparent;
        border-radius: 8px;
        background: transparent;
        color: var(--nc-muted);
        font: inherit;
        font-size: 13px;
        font-weight: 650;
        white-space: nowrap;
        padding: 6px 10px;
        cursor: pointer;
      }
      .nc-ui .nc-nav button:hover, .nc-ui .nc-nav button[aria-pressed="true"] {
        background: var(--nc-picked);
        color: var(--nc-ink);
      }
      .nc-ui .nc-count {
        border-radius: 5px;
        background: color-mix(in srgb, currentColor 10%, transparent);
        padding: 0 5px;
        font-size: 10px;
        font-variant-numeric: tabular-nums;
      }
      .nc-ui .nc-directory {
        flex: 0 0 auto;
        margin: 0;
        padding: 4px clamp(12px, 3vw, 28px);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        user-select: text;
        background: var(--nc-surface);
        color: var(--nc-muted);
        font: 10.5px/1.5 ui-monospace, monospace;
      }
      .nc-ui .nc-drafts { gap: 8px; padding: 6px clamp(12px, 3vw, 28px) 11px; }
      .nc-ui .nc-draft {
        display: grid;
        align-items: center;
        flex: none;
        max-width: min(250px, 75vw);
        padding: 6px 11px;
        border: 1px solid var(--nc-line);
        border-radius: 9px;
        background: transparent;
        color: inherit;
        text-align: left;
        font: inherit;
        cursor: pointer;
      }
      .nc-ui .nc-draft:hover, .nc-ui .nc-draft[aria-pressed="true"] {
        border-color: var(--nc-focus);
        background: var(--nc-picked);
      }
      .nc-ui .nc-draft-name, .nc-ui .nc-draft-meta { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .nc-ui .nc-draft-name { font-size: 12px; font-weight: 650; }
      .nc-ui .nc-draft-meta { color: var(--nc-muted); font-size: 10.5px; }
      .nc-ui .nc-read-scroll, .nc-ui .nc-board {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: clamp(10px, 2.5vw, 25px);
        background: var(--nc-canvas);
      }
      .nc-ui .nc-paper {
        max-width: 810px;
        box-sizing: border-box;
        margin: 0 auto;
        padding: clamp(14px, 3vw, 34px);
        border: 1px solid var(--nc-line);
        border-radius: 14px;
        background: var(--nc-surface);
        box-shadow: 0 5px 18px rgb(20 42 32 / .05);
      }
      .nc-ui .nc-paper-heading, .nc-ui .nc-passage-copy {
        font-family: Georgia, "Songti SC", "Noto Serif CJK SC", "Noto Sans CJK SC", serif;
        overflow-wrap: anywhere;
      }
      .nc-ui .nc-paper-heading { margin: 3px 0 5px; font-size: clamp(18px, 2.8vw, 27px); font-weight: 700; }
      .nc-ui .nc-paper-meta { color: var(--nc-muted); font-size: 11px; }
      .nc-ui .nc-paper-header { border-bottom: 1px solid var(--nc-line); padding-bottom: 13px; margin-bottom: 13px; }
      .nc-ui .nc-passage {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        margin: 3px 0;
        padding: 6px 8px 6px 10px;
        border-inline-start: 3px solid transparent;
        border-radius: 0 8px 8px 0;
      }
      .nc-ui .nc-passage[data-current="true"] { border-color: var(--nc-focus); background: var(--nc-canvas); }
      .nc-ui .nc-passage[data-mark="good"] { border-color: var(--nc-accent, #288257); background: var(--nc-picked); }
      .nc-ui .nc-passage[data-mark="bad"] { border-color: var(--nc-error, #c7483d); background: var(--nc-rejected); }
      .nc-ui .nc-passage-copy { font-size: 16px; line-height: 1.9; white-space: pre-wrap; user-select: text; }
      .nc-ui .nc-passage-actions { display: flex; gap: 4px; flex: 0 0 96px; justify-content: flex-end; padding-top: 3px; opacity: 0; pointer-events: none; }
      .nc-ui .nc-passage[data-show-actions="true"] .nc-passage-actions, .nc-ui .nc-passage:focus-within .nc-passage-actions {
        opacity: 1;
        pointer-events: auto;
      }
      .nc-ui .nc-reading-status, .nc-ui .nc-footer {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        padding-inline: clamp(12px, 3vw, 28px);
        background: var(--nc-surface);
        border-top: 1px solid var(--nc-line);
      }
      .nc-ui .nc-reading-status { flex-wrap: wrap; gap: 3px 14px; padding-block: 6px; color: var(--nc-muted); font-size: 11px; }
      .nc-ui .nc-reading-status progress { width: 64px; height: 5px; accent-color: var(--nc-accent, #297364); }
      .nc-ui .nc-reading-status span:first-child { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .nc-ui .nc-footer { gap: 8px; padding-block: 9px; }
      .nc-ui .nc-footer button { white-space: nowrap; }
      .nc-ui .nc-footer button:disabled { opacity: .75; }
      .nc-ui .nc-board-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .nc-ui .nc-board-top p { color: var(--nc-muted); margin: 4px 0 0; font-size: 12px; }
      .nc-ui .nc-board-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .nc-ui .nc-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 8px; margin: 14px 0; }
      .nc-ui .nc-metric, .nc-ui .nc-table-wrap { border: 1px solid var(--nc-line); border-radius: 11px; background: var(--nc-surface); }
      .nc-ui .nc-metric { padding: 9px 11px; }
      .nc-ui .nc-metric dt { color: var(--nc-muted); font-size: 11px; }
      .nc-ui .nc-metric dd { margin: 1px 0 0; font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .nc-ui .nc-table-wrap { overflow: auto; }
      .nc-ui .nc-table { width: 100%; min-width: 720px; border-collapse: collapse; }
      .nc-ui .nc-table thead, .nc-ui .nc-table tbody tr:hover, .nc-ui .nc-table tbody tr:focus-within { background: var(--nc-canvas); }
      .nc-ui .nc-table tbody tr:last-child td { border-bottom: 0 !important; }
      .nc-ui .nc-chapter-link { background: transparent; border: 0; padding: 0; text-align: left; color: var(--nc-accent, #297364); font: inherit; font-weight: 650; cursor: pointer; }
      .nc-ui .nc-chapter-link:hover { text-decoration: underline; text-underline-offset: 3px; }
      @media (max-width: 640px) {
        .nc-ui .nc-header { padding-block: 10px; gap: 8px; }
        .nc-ui .nc-brand-mark { width: 34px; height: 34px; padding: 8px; border-radius: 9px; }
        .nc-ui .nc-title { font-size: 18px; }
        .nc-ui .nc-folder { max-width: none; }
        .nc-ui .nc-shell { border-radius: 13px; }
        .nc-ui .nc-nav { padding-bottom: 6px; }
        .nc-ui .nc-nav button { font-size: 12px; padding-inline: 8px; }
        .nc-ui .nc-passage { flex-wrap: wrap; gap: 4px; }
        .nc-ui .nc-passage-copy { font-size: 15px; }
        .nc-ui .nc-passage-actions { display: none; flex-basis: 100%; }
        .nc-ui .nc-passage[data-show-actions="true"] .nc-passage-actions, .nc-ui .nc-passage:focus-within .nc-passage-actions { display: flex; }
      }
    `

    function StudioMark(props) {
      return React.createElement(
        'svg',
        { className: props.className, width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        React.createElement('path', {
          d: 'M6 19H3V4h12v2m-6 3h11v12H8V9h1m2 4h6m-6 4h6',
          stroke: 'currentColor',
          strokeWidth: 1.55,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    const btn = (extra) => ({
      border: '1px solid ' + C.border,
      background: 'transparent',
      color: 'inherit',
      borderRadius: 8,
      padding: '4px 10px',
      fontSize: 12,
      cursor: 'pointer',
      lineHeight: 1.4,
      ...extra,
    })

    /** 侧栏入口：一行可点标题 */
    function CraftEntry(props) {
      const open = useOpen()
      const t = props.t
      return React.createElement(
        'button',
        {
          type: 'button',
          onClick: () => setOpen(!open),
          'aria-expanded': open,
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '8px 12px',
            background: open ? 'rgba(41,115,100,0.14)' : 'transparent',
            border: 'none',
            color: 'inherit',
            cursor: 'pointer',
            fontSize: 13,
            textAlign: 'left',
          },
        },
        React.createElement(StudioMark, {}),
        React.createElement('span', null, t('entry')),
      )
    }

    function UpdateResult({ t, data }) {
      const h = React.createElement
      const { hostVersion, platform, nodeVersion, pluginVersion, compatibility, plugin, dsh, partial } = data
      const verdict = (info) => {
        const label = {
          tested: t('updatesTested'), declared: t('updatesDeclared'),
          incompatible: t('updatesIncompatible'), unknown: t('updatesUnverified'),
        }
        const warn = { color: 'var(--nc-error, #b03930)' }
        return h('div', null,
          h('p', { style: info?.status === 'incompatible' ? warn : undefined },
            label[info?.status] ?? label.unknown),
          info?.requires && h('small', null, t('updatesRequires') + ' ' + info.requires),
          info?.nodeOk === false && h('p', { style: warn }, t('updatesNode') + ' ' + info.nodeRange),
        )
      }
      const release = (isHost) => {
        const row = isHost ? dsh : plugin
        const current = isHost ? hostVersion : pluginVersion
        const title = isHost ? t('updatesDsh') : t('updatesPlugin')
        if (!row) return h('section', null, h('strong', null, title), h('p', null, t('updatesUnavailable')))
        const href = isHost ? 'https://github.com/deepseek-ai/deepseek-harness/releases'
          : row.source === 'github' ? 'https://github.com/shiyan688/dsh-novel-craft/releases/latest'
          : 'https://www.npmjs.com/package/dsh-novel-craft'
        const status = row.newer ? t('updatesAvailable') : !current || (!isHost && partial) ? null
          : current === row.version ? t('updatesLatest') : t('updatesAhead')
        return h('section', null,
          h('strong', null, title + ' · ' + row.version),
          row.version.includes('-') && h('small', null, ' · ' + t('updatesRC')),
          status && h('p', null, status),
          row.newer && h('div', null,
            h('small', null, isHost ? t('updatesForHost') : t('updatesForPlugin')),
            verdict(row.compatibility),
            isHost && row.nodeRange && h('p', { style: row.nodeOk === false ? { color: 'var(--nc-error, #b03930)' } : undefined },
              (row.nodeOk === false ? t('updatesNode') : t('updatesNodeRange')) + ' ' + row.nodeRange),
            h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t('updatesNotes')),
          ),
          !isHost && partial && h('p', null, t('updatesPartial')),
        )
      }
      return h('div', null,
        h('strong', null, t('updatesInstalled') + ' · ' + pluginVersion),
        h('p', null, t('updatesHost') + ' · ' + (hostVersion || t('updatesUnknown')) +
          (platform ? ' (' + platform + ')' : '') + ' · Node.js ' + nodeVersion),
        verdict(compatibility),
        release(false), release(true),
      )
    }

    function UpdateCheck({ t }) {
      const h = React.createElement
      const dialog = useRef(null)
      const [view, dispatch] = React.useReducer((state, event) => {
        if (event.type === 'open') return { loading: true }
        if (event.type === 'close') return null
        return state && { loading: false, data: event.data }
      }, null)
      useEffect(() => {
        if (view && !dialog.current.open) dialog.current.showModal()
      }, [view])
      const check = async () => {
        if (view?.loading) return
        dispatch({ type: 'open' })
        const data = await postJson('updates', { action: 'check' }).catch(() => null)
        dispatch({ type: 'done', data })
      }
      return h(React.Fragment, null,
        h('button', { type: 'button', className: 'nc-update-button', 'aria-haspopup': 'dialog',
          onClick: check, style: btn() }, t('checkUpdates')),
        view && h('dialog', {
          ref: dialog, className: 'nc-updates', 'aria-label': t('checkUpdates'),
          onKeyDown: (event) => event.stopPropagation(),
          onClose: () => dispatch({ type: 'close' }),
        },
        h('h2', null, t('checkUpdates')),
        h('small', null, t('updatesPrivacy')),
        h('div', { role: 'status', 'aria-live': 'polite', style: { marginTop: 14 } },
          view.loading ? t('updatesWaiting') : view.data ? h(UpdateResult, { t, data: view.data }) : t('updatesFailed')),
        h('footer', null,
          h('button', { type: 'button', style: btn(), disabled: view.loading, onClick: check }, t('updatesRetry')),
          h('button', { type: 'button', style: btn(), onClick: () => dialog.current.close() }, t('close')),
        )),
      )
    }

    /** 抽卡工作台面板 */
    function CraftWorkbench(props) {
      const open = useOpen()
      const { t, scope, getWs } = props
      const [dir, setDir] = useState('')
      const [state, setState] = useState(null)
      const [active, setActive] = useState(0)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [picker, setPicker] = useState(false)
      const [tab, setTab] = useState('cards')
      const [distillResult, setDistillResult] = useState(null) // 提炼出的规律，等作者勾选
      const [distilling, setDistilling] = useState(false)
      const [activeSeg, setActiveSeg] = useState(0) // 阅读光标：读到第几段
      const [hoverSeg, setHoverSeg] = useState(-1) // 鼠标停在哪段（那种段落才浮出标记按钮）
      // 0.2：作品看板 / 当前打开的章节。章节、情节、全书三个面板共用一份看板数据。
      const [ws, setWs] = useState(null)
      const [wsBusy, setWsBusy] = useState(false)
      const [wsError, setWsError] = useState('')
      const [wsNonce, setWsNonce] = useState(0)
      const [chapter, setChapter] = useState(null)
      const [checkBusy, setCheckBusy] = useState(false)
      const [wizard, setWizard] = useState(false)
      // 取用原因：标 👍 的段落顺手写一句"为什么用这一段"，合并时自动进「取用段落表」
      const [reasonAt, setReasonAt] = useState(-1)
      const [reasonText, setReasonText] = useState('')
      const shellRef = useRef(null)

      useEffect(() => {
        if (!open || shellRef.current === null) return undefined
        const previouslyFocused = document.activeElement
        shellRef.current.focus()
        return () => {
          if (previouslyFocused?.isConnected) previouslyFocused.focus()
        }
      }, [open])

      // 配置里的候选目录同步到工作台
      useEffect(() => {
        if (scope === undefined || scope === null) return
        const sync = () => {
          const snap = scope.getSnapshot()
          const v = snap && snap.value && typeof snap.value === 'object' ? snap.value.candidateDir : ''
          setDir(typeof v === 'string' ? v : '')
        }
        sync()
        return scope.subscribe(sync)
      }, [scope])

      const fetchState = useCallback(async () => {
        const r = await fetchApi('state', { headers: { accept: 'application/json' } })
        // 插件被停用（宿主 503）或路由没注册时，别把它显示成"这个目录下没有候选稿"
        if (!r.ok) {
          const body = await r.json().catch(() => null)
          throw new Error(body !== null && body.error !== undefined ? String(body.error) : 'HTTP ' + String(r.status))
        }
        return await r.json()
      }, [])

      /** 重新拉状态；切目录后宿主配置可能还在落盘，对不上就再等一拍。 */
      const reload = useCallback(
        async (expect) => {
          setBusy(true)
          setNotice(t('loading'))
          try {
            let data = await fetchState()
            let stale = false
            if (typeof expect === 'string' && expect !== '' && data.candidateDir !== expect) {
              await new Promise((resolve) => setTimeout(resolve, 150))
              data = await fetchState()
              stale = data.candidateDir !== expect
            }
            setState(data)
            setActive(0)
            setActiveSeg(0)
            // 宁可提示"没跟上"，也不要让界面安静地显示上一个目录的候选稿
            setNotice(stale ? t('dirLag') : '')
          } catch (e) {
            setNotice(String(e && e.message ? e.message : e))
          } finally {
            setBusy(false)
          }
        },
        [fetchState, t],
      )

      useEffect(() => {
        if (open && state === null) void reload()
      }, [open, state, reload])

      /** 选择器选定目录：存进设置（随作品走）再重新载入。 */
      // 换了目录就等于换了一本书：旧看板立刻作废，免得显示上一本的章节
      // 换篇就把取用原因的输入框收起来：否则 A 稿第 3 段写到一半换到 B 稿，
      // B 稿第 3 段下面会浮出带旧文本的输入框，一按回车就把原因记到了 B 上。
      useEffect(() => {
        setReasonAt(-1)
      }, [active, dir])

      const applyDir = useCallback(
        async (path) => {
          if (scope !== undefined && scope !== null) {
            try {
              await scope.set('candidateDir', path)
            } catch (e) {
              setNotice(String(e && e.message ? e.message : e))
              return
            }
          }
          setDir(path)
          setState(null) // 先清空：否则 reload 完成前卡片区还显示上一本书的候选稿
          // 换了目录就是换了作品：凡是"属于上一本"的临时状态全部清掉。
          // 否则旧书的规律审阅块会把规律采纳进新书、旧书的合并稿会被写进新书的一章。
          setWs(null)
          setChapter(null)
          setWizard(false)
          setReasonAt(-1)
          setReasonText('')
          setDistillResult(null)
          setWsNonce((n) => n + 1)
          await reload(path)
        },
        [reload, scope],
      )

      /**
       * 标记串行化：按住 G 时一秒会发几十个请求，每个响应都把整个 marks 快照写回 state。
       * 乱序返回时界面会跳回旧快照，作者看到"刚标的没粘住"。排成一条链，行为可预期。
       */
      const markChainRef = useRef(Promise.resolve())

      const mark = (file, index, value, options) => {
        // 排进串行链：连标时的每个请求都基于最新的快照，响应也不会乱序覆盖界面
        const run = async () => {
          const current = state && state.marks && state.marks[file] ? state.marks[file][String(index)] : undefined
          // 鼠标点：再点一次取消（toggle）；键盘连标：一律置成目标值，免得一路标一路被切掉
          const toggle = options === undefined || options.toggle !== false
          const next = toggle && current === value ? null : value
          setBusy(true)
          try {
            const r = await fetchApi('marks', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              // reason 只在作者写了的时候带上：不写就不动那份取用理由文件
              body: JSON.stringify(
                options !== undefined && typeof options.reason === 'string'
                  ? { file, index, mark: next, reason: options.reason }
                  : { file, index, mark: next },
              ),
            })
            const data = await r.json()
            if (data.error !== undefined) throw new Error(data.error)
            setState((prev) => (prev === null ? prev : { ...prev, marks: data.marks }))
            setNotice(next === 'good' ? t('savedGood') : next === 'bad' ? t('savedBad') : '')
          } catch (e) {
            setNotice(String(e && e.message ? e.message : e))
          } finally {
            setBusy(false)
          }
        }
        const chained = markChainRef.current.then(run, run)
        markChainRef.current = chained.catch(() => {})
        return chained
      }

      /** 提炼规律：原文只进这一次便宜的辅助调用，产出条目给作者勾选。 */
      const runDistill = async (mode) => {
        if (mode === 'discard') {
          setDistillResult(null)
          setNotice('')
          return
        }
        setDistilling(true)
        setNotice(t('distilling'))
        try {
          const r = await fetchApi('distill', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          })
          const data = await r.json().catch(() => null)
          if (data === null) throw new Error(t('hostTooOld'))
          if (data.error !== undefined) throw new Error(data.error)
          setDistillResult(data)
          setNotice('')
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setDistilling(false)
        }
      }

      /** 采纳勾选的规律：写进档案（只有规律），水位推到已采纳的标注。 */
      const adoptRules = async (items, model) => {
        setBusy(true)
        try {
          const r = await fetchApi('rules', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ items, model }),
          })
          const data = await r.json().catch(() => null)
          if (data === null) throw new Error(t('hostTooOld'))
          if (data.error !== undefined) throw new Error(data.error)
          setDistillResult(null)
          setNotice(t('adoptedN') + ' ' + data.added + ' / ' + items.length)
          await reload()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy(false)
        }
      }

      /** 收录证据：原文写进「证据摘录.md」，档案只刷新自动块。 */
      const updateEvidence = async () => {
        setBusy(true)
        try {
          const r = await fetchApi('evidence', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          })
          const data = await r.json().catch(() => null)
          if (data === null) throw new Error(t('hostTooOld'))
          if (data.error !== undefined) throw new Error(data.error)
          setNotice(t('evidenceUpdated') + ' · ' + data.evidenceCount + ' ' + t('evidenceUnit'))
          await reload()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy(false)
        }
      }

      /** 展开看原文时才拉正文：几 KB 的东西不必每次首屏都拖着。 */
      const fetchEvidenceDoc = async () => {
        try {
          const r = await fetchApi('evidence-text', { headers: { accept: 'application/json' } })
          const data = await r.json().catch(() => null)
          if (data === null || data.error !== undefined) return ''
          return typeof data.text === 'string' ? data.text : ''
        } catch {
          return ''
        }
      }

      // 读稿是连续动作，键盘优先：j/k 换段、G 标好、B 标坏、空格取消、n/p 换篇。
      // 输入框里打字、开着目录选择器、或不在「抽卡」页时一律让位。
      useEffect(() => {
        if (!open || tab !== 'cards' || picker || typeof window === 'undefined' || window.addEventListener === undefined) return undefined
        const onKey = (event) => {
          if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
          if (isTypingTarget(event.target) || (event.key === ' ' && event.target?.closest?.('button, a'))) return
          const action = keyToAction(event.key)
          if (action === null) return
          const list = state !== null && Array.isArray(state.candidates) ? state.candidates : []
          const file = list[active]
          if (file === undefined) return
          const total = Array.isArray(file.segments) ? file.segments.length : 0
          event.preventDefault()
          if (action === 'next') setActiveSeg((prev) => Math.min(prev + 1, Math.max(total - 1, 0)))
          else if (action === 'prev') setActiveSeg((prev) => Math.max(prev - 1, 0))
          else if (action === 'good' || action === 'bad') {
            void mark(file.file, activeSeg, action === 'good' ? 'good' : 'bad', { toggle: false })
            setActiveSeg((prev) => Math.min(prev + 1, Math.max(total - 1, 0)))
          } else if (action === 'clear') {
            // 没标过的段落就别写了（省一次落盘，也免得刷出"已取消"的空提示）
            const entry = state !== null && state.marks !== null && typeof state.marks === 'object' ? state.marks[file.file] : undefined
            const existing = entry !== undefined && entry !== null && typeof entry === 'object' ? entry[String(activeSeg)] : undefined
            if (existing !== undefined) void mark(file.file, activeSeg, null)
          }
          else if (action === 'nextFile') {
            setActive(Math.min(active + 1, list.length - 1))
            setActiveSeg(0)
          } else if (action === 'prevFile') {
            setActive(Math.max(active - 1, 0))
            setActiveSeg(0)
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      })

      // 光标换段时把它带进视野中间，读长稿不用自己找位置
      useEffect(() => {
        if (!open || tab !== 'cards' || typeof document === 'undefined') return
        const node = document.querySelector('[data-seg="' + String(activeSeg) + '"]')
        if (node !== null && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' })
      }, [activeSeg, active, open, tab])

      /** 看板刷新：改完批注、生成写作包、体检之后都调它。 */
      const reloadWorkspace = useCallback(() => setWsNonce((n) => n + 1), [])

      // 作品看板按需拉取：只在切到章节/情节/全书时才打这一个接口，
      // 拉一次三个面板共用；正文与全书体检都不在首屏成本里。
      useEffect(() => {
        if (!open) return undefined
        if (tab === 'cards' || tab === 'profile') return undefined
        let alive = true
        setWsBusy(true)
        // 情节页要的是体检结论：首访时顺便算一遍（本地统计，读的是各章正文，不进模型上下文）
        postJson('workspace', { deep: tab === 'plot' })
          .then((data) => {
            if (!alive) return
            setWs(data)
            setWsError('')
          })
          .catch((e) => {
            if (alive) setWsError(String(e && e.message ? e.message : e))
          })
          .finally(() => {
            if (alive) setWsBusy(false)
          })
        return () => {
          alive = false
        }
      }, [open, tab, wsNonce])

      /** 体检是显式动作：点一次算一遍，结果由宿主半区缓存十分钟。 */
      const runChecks = async () => {
        setCheckBusy(true)
        try {
          await postJson('check', { refresh: true })
          setWsNonce((n) => n + 1)
        } catch (e) {
          setWsError(String(e && e.message ? e.message : e))
        } finally {
          setCheckBusy(false)
        }
      }

      const setTension = async (chapterNo, value) => {
        try {
          await postJson('tension', { chapter: chapterNo, value })
          setWsNonce((n) => n + 1)
        } catch (e) {
          setWsError(String(e && e.message ? e.message : e))
        }
      }

      if (!open) return null

      const candidates = state && Array.isArray(state.candidates) ? state.candidates : []
      const current = candidates[active]
      const marks = state && state.marks ? state.marks : {}
      const markOf = (file, i) => (marks[file] ? marks[file][String(i)] : undefined)
      const labels = candidateLabels(candidates.map((c) => c.file))

      /** 界面里保存档案正文；成功返回 true，好让编辑态退出。 */
      const saveProfile = async (content) => {
        setBusy(true)
        try {
          const r = await fetchApi('profile', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ content }),
          })
          // 旧宿主半区没有这个接口：会回 SPA 的 HTML 或 405，别把解析错误甩给作者
          const data = await r.json().catch(() => null)
          if (data === null) throw new Error(t('hostTooOld'))
          if (data.error !== undefined) throw new Error(data.error)
          setState((prev) =>
            prev === null ? prev : { ...prev, profile: data.profile, profileUpdatedAt: data.profileUpdatedAt },
          )
          setNotice(t('savedOk'))
          return true
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
          return false
        } finally {
          setBusy(false)
        }
      }

      /** 从档案的"来源"点回抽卡视图的那一篇。 */
      const jumpToFile = (file) => {
        const index = candidates.findIndex((c) => c.file === file)
        if (index === -1) return
        setActive(index)
        setTab('cards')
      }

      const hostReady = state !== null && state.stats !== null && typeof state.stats === 'object'
      const pendingCount = hostReady && typeof state.stats.pending === 'number' ? state.stats.pending : 0


      // 已标注段数：tab 上带个数字，一眼知道档案攒了多少证据
      let markedCount = 0
      for (const entry of Object.values(marks)) {
        if (entry === null || typeof entry !== 'object') continue
        for (const value of Object.values(entry)) {
          if (value === 'good' || value === 'bad') markedCount += 1
        }
      }
      const tabBtn = (id, label, count = 0) =>
        React.createElement(
          'button',
          { type: 'button', onClick: () => setTab(id), 'aria-pressed': tab === id },
          label,
          count > 0 ? React.createElement('span', { className: 'nc-count' }, count) : null,
        )

      return React.createElement(
        'div',
        {
          className: 'nc-ui nc-overlay',
          onMouseDown: (e) => {
            if (e.target === e.currentTarget) setOpen(false)
          },
        },
        React.createElement('style', null, WORKBENCH_CSS),
        React.createElement(
          'div',
          {
            className: 'nc-shell',
            ref: shellRef,
            tabIndex: -1,
            role: 'dialog',
            'aria-label': t('title'),
            onKeyDown: (event) => {
              if (event.key !== 'Escape' || isTypingTarget(event.target)) return
              event.stopPropagation()
              if (picker) setPicker(false)
              else setOpen(false)
            },
          },
          React.createElement(
            'header',
            { className: 'nc-header' },
            React.createElement(
              'div',
              { className: 'nc-brand' },
              React.createElement(StudioMark, { className: 'nc-brand-mark' }),
              React.createElement(
                'div',
                null,
                React.createElement('div', { className: 'nc-kicker' }, t('studio')),
                React.createElement('h1', { className: 'nc-title' }, t('title')),
              ),
            ),
            React.createElement(
              'div',
              { className: 'nc-header-actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'nc-folder',
                  onClick: () => setPicker(true),
                  title: dir === '' ? t('pickHint') : dir,
                  'aria-label': t('pickDir'),
                  'aria-expanded': picker,
                  style: btn({
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    fontSize: 12,
                    textAlign: 'left',
                    color: C.sub,
                    background: C.bg,
                  }),
                },
                React.createElement('span', { 'aria-hidden': true }, '▱'),
                React.createElement(
                  'span',
                  { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                  dir === '' ? t('pickDir') : baseNameOf(dir) || dir,
                ),
                React.createElement('span', { 'aria-hidden': true }, '⌄'),
              ),
              React.createElement(UpdateCheck, { t }),
              React.createElement('button', { type: 'button', className: 'nc-icon-button', onClick: () => void reload(), disabled: busy, title: t('load'), 'aria-label': t('load'), style: btn({ fontSize: 15 }) }, '↻'),
              React.createElement('button', { type: 'button', className: 'nc-icon-button', onClick: () => setOpen(false), title: t('close'), 'aria-label': t('close'), style: btn({ fontSize: 14 }) }, '✕'),
            ),
          ),
          React.createElement(
            'nav',
            { className: 'nc-nav', 'aria-label': t('workbenchNav') },
            tabBtn('cards', t('tabCards')),
            tabBtn('chapters', t('tabChapters')),
            tabBtn('plot', t('tabPlot')),
            tabBtn('stage', t('tabStage')),
            tabBtn('profile', t('tabProfile'), markedCount),
          ),
          // 章节 / 情节 / 全书：都靠同一份看板数据；没认出作品根时给一条明确的出路
          tab === 'cards' || tab === 'profile'
            ? null
            : wsError !== ''
              ? React.createElement(
                  'div',
                  { style: { flex: 1, overflow: 'auto', padding: '16px 18px' } },
                  React.createElement('div', { style: { color: TONE.error, fontSize: 13, marginBottom: 8 } }, t('wError') + '：' + wsError),
                  React.createElement('button', { onClick: reloadWorkspace, style: btn({ fontSize: 12.5 }) }, t('wRetry')),
                  React.createElement('div', { style: { marginTop: 10 } }, React.createElement('button', { onClick: () => setPicker(true), style: btn({ fontSize: 12.5 }) }, '📁 ' + t('wSetProject'))),
                )
              : tab === 'chapters'
                ? wizard === true
                  ? React.createElement(NewChapterWizard, {
                      t,
                      // 默认章号＝下一章：作者点「开新章」时十有八九就是写下一章
                      chapter: ws !== null && Array.isArray(ws.chapters) && ws.chapters.length > 0 ? Math.max(...ws.chapters.map((c) => c.chapter)) + 1 : 1,
                      onBack: () => setWizard(false),
                      onDone: () => {
                        setWizard(false)
                        reloadWorkspace()
                      },
                      onGoCards: async (dir) => {
                        // 候选目录就是刚写出来的那个：顺手设成当前卡池并跳过去，作者不用记路径
                        setWizard(false)
                        setTab('cards')
                        await applyDir(dir)
                      },
                    })
                  : chapter === null
                  ? React.createElement(ChapterBoard, {
                      t,
                      ws,
                      busy: wsBusy,
                      onOpen: (n) => setChapter(n),
                      onRefresh: reloadWorkspace,
                      onTension: (n, v) => void setTension(n, v),
                      onPickDir: () => setPicker(true),
                      onNewChapter: () => setWizard(true),
                    })
                  : React.createElement(ChapterDetail, {
                      t,
                      chapter,
                      pickerOpen: picker,
                      onBack: () => setChapter(null),
                      onChanged: reloadWorkspace,
                    })
                : tab === 'plot'
                  ? React.createElement(PlotView, {
                      t,
                      ws,
                      busy: checkBusy,
                      onRunChecks: () => void runChecks(),
                      onOpenChapter: (n) => {
                        setChapter(n)
                        setTab('chapters')
                      },
                    })
                  : React.createElement(StageView, { t, ws, onReload: reloadWorkspace }),
          tab === 'profile'
            ? React.createElement(ProfileView, {
                t,
                state,
                dir,
                busy,
                distill: distillResult,
                distilling,
                onDistill: (mode) => void runDistill(mode),
                onAdopt: adoptRules,
                onEvidenceDoc: fetchEvidenceDoc,
                onEvidence: () => void updateEvidence(),
                onSave: saveProfile,
                onJump: jumpToFile,
                onPickDir: () => setPicker(true),
              })
            : null,
          tab === 'cards' && dir !== ''
            ? React.createElement('div', { className: 'nc-directory', title: dir }, dir)
            : null,
          // 候选切换
          tab !== 'cards' || candidates.length === 0
            ? null
            : React.createElement(
                'nav',
                { className: 'nc-drafts', 'aria-label': t('draftNav') },
                ...candidates.map((candidate, i) => {
                  const markedHere = Object.keys(marks[candidate.file] ?? {}).length
                  const chars = candidate.segments.reduce((sum, seg) => sum + charCount(seg), 0)
                  return React.createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'nc-draft',
                      key: candidate.file,
                      onClick: () => {
                        setActive(i)
                        setActiveSeg(0)
                      },
                      title: candidate.file,
                      'aria-pressed': i === active,
                    },
                    React.createElement(
                      'span',
                      null,
                      React.createElement('span', { className: 'nc-draft-name' }, labels[i]),
                      React.createElement(
                        'span',
                        { className: 'nc-draft-meta' },
                        formatChars(chars) + (markedHere > 0 ? ' · ' + t('wMarksShort') + ' ' + markedHere : ''),
                      ),
                    ),
                  )
                }),
              ),
          // 读稿区：用独立的正文纸面托住阅读内容，标注操作留在段落边上
          React.createElement(
            'div',
            { className: 'nc-read-scroll', hidden: tab !== 'cards' },
            state === null
              ? React.createElement(
                  'div',
                  { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, paddingTop: 64 } },
                  React.createElement('div', { style: { color: C.sub, fontSize: 14 } }, dir === '' ? t('noDir') : t('loading')),
                  React.createElement(
                    'button',
                    {
                      onClick: () => setPicker(true),
                      style: btn({
                        background: C.accent,
                        borderColor: C.accent,
                        color: '#fff',
                        fontWeight: 600,
                        fontSize: 14,
                        padding: '10px 18px',
                      }),
                    },
                    '📁 ' + t('pickDir'),
                  ),
                  React.createElement('div', { style: { color: C.sub, fontSize: 12 } }, t('pickHint')),
                )
              : current === undefined
                ? React.createElement(
                    'div',
                    { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, paddingTop: 56 } },
                    React.createElement('div', { style: { color: C.sub, fontSize: 13 } }, t('empty')),
                    React.createElement(
                      'button',
                      { onClick: () => setPicker(true), style: btn({ fontSize: 13, padding: '8px 16px' }) },
                      '📁 ' + t('changeDir'),
                    ),
                  )
                : React.createElement(
                    'div',
                    { className: 'nc-paper' },
                    React.createElement(
                      'header',
                      { className: 'nc-paper-header' },
                      React.createElement('div', { className: 'nc-kicker' }, t('draftReader')),
                      React.createElement('h2', { className: 'nc-paper-heading' }, labels[active]),
                      React.createElement('div', { className: 'nc-paper-meta' }, current.segments.length + ' ' + t('segUnit') + ' · ' + formatChars(current.segments.reduce((sum, seg) => sum + charCount(seg), 0))),
                    ),
                    markedCount === 0
                      ? React.createElement(
                          'div',
                          {
                            style: {
                              fontSize: 12,
                              color: C.sub,
                              lineHeight: 1.8,
                              marginBottom: 10,
                              padding: '6px 10px',
                              border: '1px dashed ' + C.border,
                              borderRadius: 8,
                            },
                          },
                          t('firstRunHint'),
                        )
                      : null,
                    ...current.segments.map((seg, i) => {
                      const m = markOf(current.file, i)
                      const isCurrent = i === activeSeg
                      const showButtons = isCurrent || hoverSeg === i || m !== undefined
                      const buttons = []
                      buttons.push(
                        React.createElement(
                          'button',
                          {
                            key: 'good',
                            onClick: (e) => {
                              e.stopPropagation()
                              void mark(current.file, i, 'good')
                            },
                            disabled: busy,
                            title: t('markGood') + '（G）',
                            'aria-pressed': m === 'good',
                            style: btn({
                              fontSize: 13,
                              padding: '1px 6px',
                              background: m === 'good' ? C.ok : 'transparent',
                              borderColor: m === 'good' ? C.ok : C.border,
                              color: m === 'good' ? '#fff' : 'inherit',
                            }),
                          },
                          t('markGood'),
                        ),
                      )
                      buttons.push(
                        React.createElement(
                          'button',
                          {
                            key: 'bad',
                            onClick: (e) => {
                              e.stopPropagation()
                              void mark(current.file, i, 'bad')
                            },
                            disabled: busy,
                            title: t('markBad') + '（B）',
                            'aria-pressed': m === 'bad',
                            style: btn({
                              fontSize: 13,
                              padding: '1px 6px',
                              background: m === 'bad' ? C.danger : 'transparent',
                              borderColor: m === 'bad' ? C.danger : C.border,
                              color: m === 'bad' ? '#fff' : 'inherit',
                            }),
                          },
                          t('markBad'),
                        ),
                      )
                      const reasonOf = state !== null && state.reasons !== undefined && state.reasons !== null ? state.reasons[current.file + '#' + String(i)] : undefined
                      if (m === 'good') {
                        buttons.push(
                          React.createElement(
                            'button',
                            {
                              key: 'reason',
                              onClick: (e) => {
                                e.stopPropagation()
                                setReasonAt(reasonAt === i ? -1 : i)
                                setReasonText(typeof reasonOf === 'string' ? reasonOf : '')
                              },
                              title: t('wNcPickReason'),
                              style: btn({
                                fontSize: 11,
                                padding: '1px 6px',
                                opacity: reasonOf === undefined ? 0.55 : 1,
                                background: reasonOf === undefined ? 'transparent' : C.accent,
                                borderColor: reasonOf === undefined ? C.border : C.accent,
                                color: reasonOf === undefined ? 'inherit' : '#fff',
                              }),
                            },
                            '✎',
                          ),
                        )
                      }
                      return React.createElement(
                        'div',
                        {
                          key: String(i),
                          className: 'nc-passage',
                          'data-seg': i,
                          'data-current': isCurrent,
                          'data-mark': m,
                          'data-show-actions': showButtons,
                          onMouseEnter: () => setHoverSeg(i),
                          onMouseLeave: () => setHoverSeg((prev) => (prev === i ? -1 : prev)),
                          onClick: () => setActiveSeg(i),
                        },
                        React.createElement(
                          'div',
                          { style: { flex: 1, minWidth: 0 } },
                          React.createElement('div', { className: 'nc-passage-copy' }, seg),
                          reasonAt === i
                            ? React.createElement(
                                'div',
                                {
                                  style: { display: 'flex', gap: 6, marginTop: 5, alignItems: 'center' },
                                  onClick: (e) => e.stopPropagation(),
                                },
                                React.createElement('input', {
                                  value: reasonText,
                                  autoFocus: true,
                                  placeholder: t('wNcReasonPlaceholder'),
                                  onChange: (e) => setReasonText(e.target.value),
                                  onKeyDown: (e) => {
                                    if (e.key === 'Enter') {
                                      void mark(current.file, i, 'good', { reason: reasonText, toggle: false })
                                      setReasonAt(-1)
                                    }
                                    if (e.key === 'Escape') setReasonAt(-1)
                                  },
                                  style: {
                                    flex: 1,
                                    minWidth: 0,
                                    background: C.bg,
                                    color: C.text,
                                    border: '1px solid ' + C.accent,
                                    borderRadius: 6,
                                    padding: '3px 7px',
                                    fontSize: 12.5,
                                    fontFamily: 'inherit',
                                  },
                                }),
                                React.createElement(
                                  'button',
                                  {
                                    onClick: () => {
                                      void mark(current.file, i, 'good', { reason: reasonText, toggle: false })
                                      setReasonAt(-1)
                                    },
                                    style: btn({ fontSize: 11.5, padding: '2px 8px' }),
                                  },
                                  t('save'),
                                ),
                                React.createElement('button', { onClick: () => setReasonAt(-1), style: btn({ fontSize: 11.5, padding: '2px 8px' }) }, t('cancel')),
                              )
                            : typeof reasonOf === 'string' && reasonOf !== ''
                              ? React.createElement(
                                  'div',
                                  {
                                    onClick: () => {
                                      setReasonAt(i)
                                      setReasonText(reasonOf)
                                    },
                                    style: { fontSize: 11.5, color: C.accent, marginTop: 3, cursor: 'pointer' },
                                  },
                                  '✎ ' + t('wNcPickReason') + '：' + reasonOf,
                                )
                              : null,
                        ),
                        React.createElement(
                          'div',
                          { className: 'nc-passage-actions' },
                          ...buttons,
                        ),
                      )
                    }),
                  ),
          ),
          // 阅读位置与快捷键
          tab !== 'cards' || current === undefined || current.segments.length === 0
            ? null
            : React.createElement(
                'div',
                { className: 'nc-reading-status' },
                React.createElement(
                  'span',
                  null,
                  activeSeg + 1 + ' / ' + current.segments.length + ' ' + t('segUnit'),
                  React.createElement('progress', { value: activeSeg + 1, max: current.segments.length, 'aria-label': t('readerPosition') }),
                ),
                React.createElement('span', null, t('keyHints')),
              ),
          React.createElement(
            'div',
            { className: 'nc-footer' },
            // 旧宿主半区没有提炼接口：按钮不摆出来，免得按了没反应
            state !== null && !hostReady
              ? React.createElement('span', { style: { fontSize: 11.5, color: C.danger, flexShrink: 0 } }, t('hostOldShort'))
              : React.createElement(
              'button',
              {
                onClick: () => {
                  setTab('profile')
                  void runDistill()
                },
                disabled: busy || distilling || pendingCount === 0,
                style: btn({
                  background: pendingCount === 0 ? 'transparent' : C.accent,
                  borderColor: pendingCount === 0 ? C.border : C.accent,
                  color: pendingCount === 0 ? C.sub : '#fff',
                  fontWeight: 600,
                  padding: '8px 16px',
                  opacity: busy || distilling ? 0.6 : 1,
                }),
              },
              '⚗️ ' + (distilling ? t('distilling') : t('distill')) + (pendingCount > 0 ? '（' + pendingCount + '）' : ''),
            ),
            React.createElement(
              'div',
              { role: 'status', title: notice, style: { flex: 1, minWidth: 0, color: C.sub, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
              notice,
            ),
            state && state.profile
              ? React.createElement(
                  'button',
                  {
                    onClick: () => {
                      setTab('profile')
                      setNotice('')
                    },
                    style: btn({ fontSize: 12 }),
                  },
                  '📋 ' + t('tabProfile'),
                )
              : null,
          ),
          // 目录选择器（点顶部「📁」打开）
          picker
            ? React.createElement(DirPicker, {
                t,
                current: dir,
                getWs,
                onPick: async (path) => {
                  await applyDir(path)
                  setPicker(false)
                },
                onClose: () => setPicker(false),
              })
            : null,
        ),
      )
    }

    /**
     * 目录选择器：三个入口（推荐 / 最近 / 浏览）+ 手动输入兜底。
     * 浏览用平台自带的 ctx.workspaces.listDirectory（宿主侧 directoryPicker），
     * 因此不需要本插件宿主半区提供列目录能力。
     */
    // ── 0.2：章节 / 情节 / 全书三个面板的公用零件 ─────────────────────────
    //
    // 这三个面板共用同一份「作品看板」数据（宿主半区一次读好），
    // 所以这里只放纯展示零件；取数、缓存、刷新都归 CraftWorkbench 管。

    /** 带占位符的词条：tf(t, 'wNoteOnSeg', { n: 3 })。 */
    const tf = (t, key, vars) => {
      let text = String(t(key))
      for (const [name, value] of Object.entries(vars === undefined ? {} : vars)) {
        text = text.split('{' + name + '}').join(String(value))
      }
      return text
    }

    /** 工作台与宿主半区之间的两个小封装：出错一律抛成人话。 */
    const getJson = async (path) => {
      const r = await fetchApi(path, { headers: { accept: 'application/json' } })
      const data = await r.json().catch(() => null)
      if (!r.ok || data === null || data.error !== undefined) {
        throw new Error(data !== null && data.error !== undefined ? String(data.error) : 'HTTP ' + String(r.status))
      }
      return data
    }
    const postJson = async (path, body) => {
      const r = await fetchApi(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body === undefined ? {} : body),
      })
      const data = await r.json().catch(() => null)
      if (!r.ok || data === null || data.error !== undefined) {
        throw new Error(data !== null && data.error !== undefined ? String(data.error) : 'HTTP ' + String(r.status))
      }
      return data
    }

    /** 方向序号 → A/B/C…（与宿主半区 core/draft.js 的 letterOf 保持一致）。 */
    const DRAFT_LETTER = (index) => {
      const n = Number(index)
      if (!Number.isInteger(n) || n < 0) return '?'
      return n < 26 ? String.fromCharCode(65 + n) : String.fromCharCode(65 + Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26))
    }

    const TONE = {
      error: '#d9534f',
      warn: '#d99000',
      info: '#5b8def',
      ok: '#2e9e6b',
    }
    const LEVEL_ORDER = { error: 0, warn: 1, info: 2 }
    const NOTE_TONE = {
      'ai-tone': '#d9534f',
      wordy: '#d99000',
      emotion: '#c46bd0',
      flat: '#5b8def',
      ooc: '#2e9e6b',
      logic: '#8a6d3b',
      info: '#3aa7a0',
      other: '#8a8f98',
    }
    const noteTone = (type) => (NOTE_TONE[type] === undefined ? NOTE_TONE.other : NOTE_TONE[type])
    const statusText = (t, status) =>
      status === 'written' ? t('wStatusWritten') : status === 'draft' ? t('wStatusDraft') : t('wStatusNone')

    /** 小标签：章节看板里到处都是这种"一眼看状态"的东西。 */
    const Chip = (props) =>
      React.createElement(
        'span',
        {
          title: props.title,
          onClick: props.onClick,
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '1px 7px',
            borderRadius: 999,
            fontSize: 11,
            lineHeight: '17px',
            color: props.tone === undefined ? C.sub : props.tone,
            background: 'color-mix(in srgb, currentColor 9%, transparent)',
            border: '1px solid color-mix(in srgb, currentColor 28%, transparent)',
            cursor: props.onClick === undefined ? 'default' : 'pointer',
            whiteSpace: 'nowrap',
          },
        },
        props.children,
      )

    const Empty = (props) =>
      React.createElement(
        'div',
        { style: { padding: '22px 4px', color: C.sub, fontSize: 13, lineHeight: 1.8 } },
        props.children,
      )

    const SectionTitle = (props) =>
      React.createElement(
        'div',
        { style: { fontSize: 12.5, fontWeight: 600, color: C.text, margin: '14px 0 6px' } },
        props.children,
      )

    /**
     * 张力曲线：横轴章节、纵轴 1-5。
     * 手工标的画实线圆点，按正文估的画虚线方点——作者一眼能分清哪些数是他自己给的。
     */
    function TensionChart(props) {
      const t = props.t
      const series = Array.isArray(props.series) ? props.series : []
      if (series.length === 0)
        return React.createElement(Empty, null, props.checked === true ? t('wPlotNoData') : t('wPlotNever'))
      const W = 720
      const H = 170
      const padL = 26
      const padR = 12
      const padT = 12
      const padB = 24
      const step = series.length <= 1 ? 0 : (W - padL - padR) / (series.length - 1)
      const x = (i) => padL + i * step
      const safe = (v) => {
        const n = Number(v)
        return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : 1
      }
      const y = (v) => padT + (H - padT - padB) * (1 - (safe(v) - 1) / 4)
      const scoreSeries = Array.isArray(props.scores) ? props.scores : []
      const scoreAt = (chapter) => {
        const hit = scoreSeries.find((s) => s.chapter === chapter)
        return hit === undefined || hit.score === null || hit.score === undefined ? null : Number(hit.score)
      }
      const yScore = (v) => padT + (H - padT - padB) * (1 - (Math.max(2, Math.min(5, v)) - 2) / 3)
      const manualPts = []
      const estPts = []
      series.forEach((point, i) => {
        if (point.source === 'manual') manualPts.push(String(x(i)) + ',' + String(y(point.value)))
        else estPts.push(String(x(i)) + ',' + String(y(point.value)))
      })
      const scoreLine = series
        .map((point, i) => {
          const s = scoreAt(point.chapter)
          return s === null ? null : String(x(i)) + ',' + String(yScore(s))
        })
        .filter((v) => v !== null)
      const grid = [1, 2, 3, 4, 5].map((v) =>
        React.createElement('line', {
          key: 'g' + String(v),
          x1: padL,
          x2: W - padR,
          y1: y(v),
          y2: y(v),
          stroke: C.border,
          strokeWidth: v === 3 ? 1 : 0.5,
          strokeDasharray: v === 3 ? '4 4' : undefined,
        }),
      )
      return React.createElement(
        'div',
        { style: { background: C.card, border: '1px solid ' + C.border, borderRadius: 10, padding: 10 } },
        React.createElement(
          'svg',
          { viewBox: '0 0 ' + String(W) + ' ' + String(H), width: '100%', height: 170 },
          grid,
          scoreLine.length > 1
            ? React.createElement('polyline', {
                points: scoreLine.join(' '),
                fill: 'none',
                stroke: TONE.ok,
                strokeWidth: 1.4,
                strokeDasharray: '2 3',
                opacity: 0.9,
              })
            : null,
          estPts.length > 1
            ? React.createElement('polyline', {
                points: estPts.join(' '),
                fill: 'none',
                stroke: C.sub,
                strokeWidth: 1.6,
                strokeDasharray: '5 4',
              })
            : null,
          manualPts.length > 1
            ? React.createElement('polyline', {
                points: manualPts.join(' '),
                fill: 'none',
                stroke: C.accent,
                strokeWidth: 2.2,
              })
            : null,
          ...series.map((point, i) =>
            React.createElement(
              'g',
              { key: 'p' + String(point.chapter), onClick: () => props.onPick(point.chapter) },
              point.source === 'manual'
                ? React.createElement('circle', {
                    cx: x(i),
                    cy: y(point.value),
                    r: 3.6,
                    fill: C.accent,
                    stroke: C.accent,
                    strokeWidth: 1.4,
                    style: { cursor: 'pointer' },
                  })
                : React.createElement('rect', {
                    x: x(i) - 3.2,
                    y: y(point.value) - 3.2,
                    width: 6.4,
                    height: 6.4,
                    fill: C.card,
                    stroke: C.sub,
                    strokeWidth: 1.4,
                    style: { cursor: 'pointer' },
                  }),
              React.createElement(
                'text',
                {
                  x: x(i),
                  y: H - 8,
                  textAnchor: 'middle',
                  fontSize: 10,
                  fill: C.sub,
                },
                String(point.chapter),
              ),
            ),
          ),
        ),
        React.createElement('div', { style: { fontSize: 11, color: C.sub, padding: '2px 4px 0' } }, t('wPlotEstimated')),
      )
    }

    /** 章节看板：一行一章。 */
    function ChapterBoard(props) {
      const t = props.t
      const ws = props.ws
      const chapters = ws !== null && Array.isArray(ws.chapters) ? ws.chapters : []
      const cell = { padding: '7px 8px', fontSize: 12.5, borderBottom: '1px solid ' + C.border, verticalAlign: 'top' }
      const head = (label, extra) =>
        React.createElement(
          'th',
          {
            style: {
              textAlign: 'left',
              padding: '6px 8px',
              fontSize: 11,
              color: C.sub,
              fontWeight: 500,
              borderBottom: '1px solid ' + C.border,
              whiteSpace: 'nowrap',
              ...(extra === undefined ? {} : extra),
            },
          },
          label,
        )
      if (ws === null || ws.found !== true) {
        // 正在读的时候别喊"没认出作品根"：大书要读几秒，作者会以为识别失败去手动指定。
        return React.createElement(
          'div',
          { style: { flex: 1, overflow: 'auto', padding: '16px 18px' } },
          props.busy === true ? React.createElement(Empty, null, t('wBusy')) : null,
          props.busy === true ? null : React.createElement('div', { style: { fontWeight: 600, marginBottom: 6 } }, '🗂 ' + t('wNoProject')),
          props.busy === true ? null : React.createElement('div', { style: { color: C.sub, fontSize: 13, lineHeight: 1.9 } }, t('wNoProjectHint')),
          props.busy === true ? null : React.createElement(
            'div',
            { style: { color: C.sub, fontSize: 12, marginTop: 12 } },
            (ws !== null && ws.candidateDir !== undefined && ws.candidateDir !== '' ? '候选目录：' + ws.candidateDir + '　' : '') +
              (ws !== null && ws.hint !== undefined ? String(ws.hint) : ''),
          ),
          props.busy === true ? null : React.createElement(
            'div',
            { style: { marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' } },
            React.createElement('button', { onClick: props.onPickDir, style: btn({ fontSize: 12.5 }) }, '📁 ' + t('wSetProject')),
            React.createElement('button', { onClick: props.onNewChapter, style: btn({ fontSize: 12.5 }) }, '✍️ ' + t('wNcOpen')),
          ),
        )
      }
      const totals = ws.totals ?? {}
      const stages = ws.stages
      const metrics = [
        [t('wChapters'), totals.chapters ?? 0],
        [t('wColWords'), formatChars(totals.chars ?? 0)],
        [t('wPacks'), totals.packs ?? 0],
        [t('wColMarks'), (totals.good ?? 0) + (totals.bad ?? 0)],
        [t('wOpenNotes'), totals.openAnnotations ?? 0],
      ]
      if (totals.avgScore != null) metrics.push([t('wColScore'), totals.avgScore])
      if (stages?.current) metrics.push([t('wStageCurrent'), String(stages.done) + '/' + String(stages.total)])
      return React.createElement(
        'section',
        { className: 'nc-board' },
        React.createElement(
          'header',
          { className: 'nc-board-top' },
          React.createElement(
            'div',
            null,
            React.createElement('div', { className: 'nc-kicker', title: ws.projectDir }, ws.name),
            React.createElement('h2', { className: 'nc-title' }, t('wBoardTitle')),
            React.createElement('p', null, t('wBoardHint')),
          ),
          React.createElement(
            'div',
            { className: 'nc-board-actions' },
            React.createElement(
              'button',
              { onClick: props.onNewChapter, style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', padding: '7px 12px' }) },
              t('wNcOpen'),
            ),
            React.createElement('button', { onClick: props.onRefresh, style: btn({ padding: '7px 12px' }) }, t('wRefresh')),
          ),
        ),
        React.createElement(
          'dl',
          { className: 'nc-metrics' },
          ...metrics.map(([label, value]) => React.createElement(
            'div',
            { className: 'nc-metric', key: label },
            React.createElement('dt', null, label),
            React.createElement('dd', null, value),
          )),
        ),
        React.createElement(
          'div',
          { className: 'nc-table-wrap', role: 'region', 'aria-label': t('wBoardTitle'), tabIndex: 0 },
          React.createElement(
            'table',
            { className: 'nc-table' },
            React.createElement(
              'thead',
              null,
              React.createElement(
                'tr',
                null,
                head(t('wColChapter')),
                head(t('wColTitle')),
                head(t('wColWords'), { textAlign: 'right' }),
                head(t('wColState')),
                head(t('wColRounds')),
                head(t('wColMarks')),
                head(t('wColNotes')),
                head(t('wColPack')),
                head(t('wColScore')),
                head(t('wColTension')),
                head(t('wColIssues')),
              ),
            ),
            React.createElement(
              'tbody',
              null,
              ...chapters.map((row) => {
                const issues = Array.isArray(row.findings) ? row.findings : []
                const worst = issues.slice().sort((a, b) => (LEVEL_ORDER[a.level] === undefined ? 3 : LEVEL_ORDER[a.level]) - (LEVEL_ORDER[b.level] === undefined ? 3 : LEVEL_ORDER[b.level]))[0]
                return React.createElement(
                  'tr',
                  { key: 'c' + String(row.chapter) },
                  React.createElement('td', { style: { ...cell, color: C.sub } }, String(row.chapter)),
                  React.createElement(
                    'td',
                    { style: cell },
                    React.createElement(
                      'button',
                      { type: 'button', className: 'nc-chapter-link', onClick: () => props.onOpen(row.chapter) },
                      row.title === '' ? '第' + String(row.chapter) + '章' : row.title,
                    ),
                  ),
                  React.createElement('td', { style: { ...cell, textAlign: 'right', color: C.sub } }, formatChars(row.chars)),
                  React.createElement(
                    'td',
                    { style: cell },
                    React.createElement(
                      Chip,
                      { tone: row.status === 'written' ? TONE.ok : row.status === 'draft' ? TONE.warn : C.sub },
                      statusText(t, row.status),
                    ),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    row.run !== undefined && row.run.exists
                      ? React.createElement(Chip, { title: row.run.rounds.map((r) => r.name).join('\n') }, String(row.run.rounds.length))
                      : React.createElement('span', { style: { color: C.sub } }, t('wNone')),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    (row.marks === undefined || row.marks === null ? 0 : row.marks.good + row.marks.bad) === 0
                      ? React.createElement('span', { style: { color: C.sub } }, t('wNone'))
                      : React.createElement(
                          Chip,
                          null,
                          '👍' + String(row.marks === undefined || row.marks === null ? 0 : row.marks.good) + ' 👎' + String(row.marks === undefined || row.marks === null ? 0 : row.marks.bad),
                        ),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    (row.annotations === undefined || row.annotations === null ? 0 : row.annotations.total) === 0
                      ? React.createElement('span', { style: { color: C.sub } }, t('wNone'))
                      : React.createElement(
                          Chip,
                          { tone: row.annotations.open > 0 ? TONE.warn : TONE.ok },
                          String(row.annotations.open) + '/' + String(row.annotations.total),
                        ),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    row.pack !== undefined && row.pack !== null && row.pack.exists
                      ? React.createElement(Chip, { tone: TONE.info, title: row.pack.path }, formatBytes(row.pack.bytes === undefined ? 0 : row.pack.bytes))
                      : React.createElement('span', { style: { color: C.sub } }, t('wNone')),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    row.comment === undefined || row.comment === null || row.comment.score === null || row.comment.score === undefined
                      ? React.createElement('span', { style: { color: C.sub } }, t('wNone'))
                      : React.createElement('span', { title: String(row.comment.count) + ' 条读者评论' }, String(row.comment.score)),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    ...[1, 2, 3, 4, 5].map((v) =>
                      React.createElement(
                        'span',
                        {
                          key: 't' + String(v),
                          onClick: () => props.onTension(row.chapter, row.tension === v ? 0 : v),
                          title: t('wPlotManual'),
                          style: {
                            cursor: 'pointer',
                            fontSize: 12,
                            color: row.tension !== null && row.tension >= v ? C.accent : C.border,
                          },
                        },
                        '●',
                      ),
                    ),
                  ),
                  React.createElement(
                    'td',
                    { style: cell },
                    issues.length === 0
                      ? React.createElement('span', { style: { color: C.sub } }, t('wNone'))
                      : React.createElement(
                          Chip,
                          { tone: TONE[worst.level] === undefined ? C.sub : TONE[worst.level], title: issues.map((f) => f.message).join('\n') },
                          String(issues.length) + ' ' + t('wIssues'),
                        ),
                  ),
                )
              }),
            ),
          ),
        ),
      )
    }

    /** 写作包面板：分节预算 + 提醒 + 全文。 */
    function PackPanel(props) {
      const t = props.t
      const pack = props.pack
      if (props.busy === true)
        return React.createElement(Empty, null, t('wBusy'))
      if (pack === null)
        return React.createElement(
          'div',
          null,
          React.createElement('div', { style: { color: C.sub, fontSize: 12.5, lineHeight: 1.8 } }, t('wPackBuildHint')),
          React.createElement(
            'button',
            { onClick: props.onBuild, style: btn({ marginTop: 8, background: C.accent, borderColor: C.accent, color: '#fff' }) },
            '📦 ' + t('wPackBuild'),
          ),
        )
      return React.createElement(
        'div',
        null,
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement('div', { style: { fontWeight: 600, fontSize: 13 } }, '📦 ' + t('wPack')),
          React.createElement(
            Chip,
            { tone: pack.budget !== undefined && pack.budget !== null && pack.budget.ok === true ? TONE.ok : TONE.warn },
            formatChars(pack.chars === undefined ? 0 : pack.chars),
          ),
          React.createElement(
            'button',
            { onClick: props.onBuild, style: btn({ fontSize: 11.5, padding: '3px 8px' }) },
            t('wRefresh'),
          ),
          React.createElement(
            'button',
            {
              onClick: () => {
                if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) void navigator.clipboard.writeText(String(pack.text))
                props.onCopied()
              },
              style: btn({ fontSize: 11.5, padding: '3px 8px' }),
            },
            props.copied === true ? t('wPackCopied') : t('wPackCopy'),
          ),
        ),
        React.createElement('div', { style: { fontSize: 11, color: C.sub, marginTop: 5, wordBreak: 'break-all' } }, t('wPackPath') + '：' + String(pack.path)),
        React.createElement(SectionTitle, null, t('wPackBudget')),
        React.createElement(
          'table',
          { style: { width: '100%', borderCollapse: 'collapse', fontSize: 12 } },
          React.createElement(
            'tbody',
            null,
            ...(Array.isArray(pack.sections) ? pack.sections : []).map((s) =>
              React.createElement(
                'tr',
                { key: s.id, title: s.source + (s.note === '' ? '' : '｜' + s.note) },
                React.createElement(
                  'td',
                  { style: { padding: '4px 0', borderBottom: '1px solid ' + C.border } },
                  s.label,
                  s.trimmed === true ? React.createElement('span', { style: { color: TONE.warn, fontSize: 11 } }, ' · 已裁') : null,
                ),
                React.createElement(
                  'td',
                  { style: { padding: '4px 0', borderBottom: '1px solid ' + C.border, textAlign: 'right', color: C.sub, whiteSpace: 'nowrap' } },
                  String(s.chars) + ' ' + t('wWords'),
                ),
              ),
            ),
          ),
        ),
        Array.isArray(pack.warnings) && pack.warnings.length > 0
          ? React.createElement(
              'div',
              { style: { marginTop: 10 } },
              React.createElement(SectionTitle, null, '⚠️ ' + t('wPackWarnings')),
              ...pack.warnings.map((w, i) =>
                React.createElement('div', { key: 'w' + String(i), style: { fontSize: 12, color: TONE.warn, lineHeight: 1.8 } }, '· ' + String(w)),
              ),
            )
          : null,
        React.createElement(SectionTitle, null, t('wPack')),
        React.createElement(
          'pre',
          {
            style: {
              margin: 0,
              padding: 10,
              background: C.card,
              border: '1px solid ' + C.border,
              borderRadius: 8,
              fontSize: 11.5,
              lineHeight: 1.75,
              whiteSpace: 'pre-wrap',
              maxHeight: 320,
              overflow: 'auto',
              userSelect: 'text',
            },
          },
          String(pack.text),
        ),
      )
    }

    /** 批注面板：列表 + 新增。 */
    function NotePanel(props) {
      const t = props.t
      const notes = Array.isArray(props.annotations) ? props.annotations : []
      const types = Array.isArray(props.types) ? props.types : []
      const open = notes.filter((a) => a.status === 'open')
      const done = notes.filter((a) => a.status !== 'open')
      const line = (a) =>
        React.createElement(
          'div',
          {
            key: a.id,
            style: {
              border: '1px solid ' + C.border,
              borderLeft: '3px solid ' + noteTone(a.type),
              borderRadius: 8,
              padding: '7px 9px',
              marginBottom: 7,
              background: a.status === 'open' ? C.card : 'transparent',
              opacity: a.status === 'resolved' ? 0.6 : 1,
            },
          },
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: C.sub } },
            React.createElement(Chip, { tone: noteTone(a.type) }, (() => {
              const hit = types.find((x) => x.id === a.type)
              return hit === undefined ? a.type : hit.label
            })()),
            React.createElement(
              'span',
              { onClick: () => props.onJump(a.seg), style: { cursor: 'pointer', borderBottom: '1px dashed ' + C.sub } },
              tf(t, 'wNoteOnSeg', { n: a.seg + 1 }),
            ),
            React.createElement('span', { style: { marginLeft: 'auto', display: 'flex', gap: 6 } },
              React.createElement(
                'span',
                { onClick: () => props.onStatus(a.id, a.status === 'open' ? 'resolved' : 'open'), style: { cursor: 'pointer' } },
                a.status === 'open' ? t('wNoteResolve') : t('wNoteReopen'),
              ),
              React.createElement('span', { onClick: () => props.onDelete(a.id), style: { cursor: 'pointer' } }, t('wNoteDelete')),
            ),
          ),
          a.quote === '' ? null : React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginTop: 3 } }, '「' + a.quote + '」'),
          a.note === '' ? null : React.createElement('div', { style: { fontSize: 12.5, marginTop: 3, lineHeight: 1.7 } }, a.note),
        )
      return React.createElement(
        'div',
        null,
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          React.createElement('div', { style: { fontWeight: 600, fontSize: 13 } }, '💬 ' + t('wNotes')),
          React.createElement(Chip, { tone: open.length > 0 ? TONE.warn : TONE.ok }, tf(t, 'wNotesOpenCount', { n: open.length })),
        ),
        React.createElement('div', { style: { fontSize: 11.5, color: C.sub, margin: '5px 0 9px', lineHeight: 1.7 } }, t('wNotesHint')),
        props.composer === null || props.composer === undefined
          ? null
          : React.createElement(
              'div',
              { style: { border: '1px solid ' + C.accent + '88', borderRadius: 8, padding: 9, marginBottom: 10, background: C.card } },
              React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginBottom: 6 } }, tf(t, 'wNoteOnSeg', { n: props.composer.seg + 1 })),
              React.createElement(
                'div',
                { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 } },
                ...(Array.isArray(props.types) ? props.types : []).map((type2) =>
                  React.createElement(
                    'span',
                    {
                      key: type2.id,
                      onClick: () => props.onComposerType(type2.id),
                      title: type2.hint,
                      style: {
                        cursor: 'pointer',
                        fontSize: 11.5,
                        padding: '2px 8px',
                        borderRadius: 999,
                        color: props.composer.type === type2.id ? '#fff' : noteTone(type2.id),
                        background: props.composer.type === type2.id ? noteTone(type2.id) : noteTone(type2.id) + '18',
                        border: '1px solid ' + noteTone(type2.id) + '55',
                      },
                    },
                    type2.label,
                  ),
                ),
              ),
              React.createElement('textarea', {
                value: props.composer.note,
                onChange: (e) => props.onComposerNote(e.target.value),
                placeholder: t('wNotePlaceholder'),
                rows: 2,
                style: {
                  width: '100%',
                  boxSizing: 'border-box',
                  resize: 'vertical',
                  background: C.bg,
                  color: C.text,
                  border: '1px solid ' + C.border,
                  borderRadius: 6,
                  padding: '6px 8px',
                  fontSize: 12.5,
                  fontFamily: 'inherit',
                },
              }),
              React.createElement(
                'div',
                { style: { display: 'flex', gap: 8, marginTop: 7 } },
                React.createElement(
                  'button',
                  { onClick: props.onComposerSave, style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontSize: 12 }) },
                  t('wNoteSave'),
                ),
                React.createElement('button', { onClick: props.onComposerCancel, style: btn({ fontSize: 12 }) }, t('wNoteCancel')),
              ),
            ),
        open.length === 0 && done.length === 0 ? React.createElement(Empty, null, t('wNotesEmpty')) : null,
        ...open.map(line),
        done.length === 0 ? null : React.createElement(SectionTitle, null, t('wNoteResolved')),
        ...done.map(line),
      )
    }

    /** 微调面板：模型只改被批注的段落，这里给作者逐段对照。 */
    function RevisionPanel(props) {
      const t = props.t
      const result = props.result
      return React.createElement(
        'div',
        null,
        React.createElement('div', { style: { fontWeight: 600, fontSize: 13 } }, '✍️ ' + t('wRevise')),
        React.createElement('div', { style: { fontSize: 11.5, color: C.sub, margin: '5px 0 9px', lineHeight: 1.7 } }, t('wReviseHint')),
        React.createElement(
          'button',
          {
            onClick: props.onRun,
            disabled: props.busy === true || props.openNotes === 0,
            style: btn({
              background: props.openNotes === 0 ? 'transparent' : C.accent,
              borderColor: props.openNotes === 0 ? C.border : C.accent,
              color: props.openNotes === 0 ? C.sub : '#fff',
              fontSize: 12.5,
            }),
          },
          props.busy === true ? t('wReviseRunning') : '✍️ ' + t('wReviseRun'),
        ),
        result === null || result === undefined
          ? null
          : React.createElement(
              'div',
              { style: { marginTop: 10 } },
              React.createElement(
                'div',
                { style: { fontSize: 11.5, color: C.sub } },
                t('wReviseModel') + '：' + String(result.model === undefined ? '' : result.model) + '　' + tf(t, 'wReviseUsed', { n: result.used }),
                result.cached === true ? '　· ' + t('wReviseRestored') : '',
                result.capped === true ? '　' + tf(t, 'wReviseCapped', { n: result.total - result.used }) : '',
              ),
              Array.isArray(result.problems) && result.problems.length > 0
                ? React.createElement(
                    'div',
                    { style: { marginTop: 8, padding: 8, border: '1px solid ' + TONE.error + '55', borderRadius: 8, background: TONE.error + '10' } },
                    React.createElement('div', { style: { fontSize: 12, fontWeight: 600, color: TONE.error } }, t('wReviseProblems')),
                    ...result.problems.map((p, i) =>
                      React.createElement('div', { key: 'p' + String(i), style: { fontSize: 12, color: TONE.error, lineHeight: 1.7 } }, '· ' + String(p)),
                    ),
                  )
                : null,
              Array.isArray(result.warnings) && result.warnings.length > 0
                ? React.createElement(
                    'div',
                    { style: { marginTop: 8, padding: 8, border: '1px solid ' + TONE.warn + '55', borderRadius: 8, background: TONE.warn + '10' } },
                    React.createElement('div', { style: { fontSize: 12, fontWeight: 600, color: TONE.warn } }, '⚠️ ' + t('wPackWarnings')),
                    ...result.warnings.map((p, i) =>
                      React.createElement('div', { key: 'n' + String(i), style: { fontSize: 12, color: TONE.warn, lineHeight: 1.7 } }, '· ' + String(p)),
                    ),
                  )
                : null,
              result.diff === undefined || result.diff.length === 0
                ? React.createElement(Empty, null, (result.hint === undefined || result.hint === '' ? t('wReviseEmpty') : String(result.hint)))
                : React.createElement(
                    'div',
                    null,
                    ...result.diff.map((item) =>
                      React.createElement(
                        'div',
                        { key: 'd' + String(item.seg), style: { border: '1px solid ' + C.border, borderRadius: 8, padding: 9, marginTop: 9, background: C.card } },
                        React.createElement(
                          'div',
                          { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5, color: C.sub } },
                          React.createElement(Chip, { tone: noteTone(item.type) }, item.type),
                          React.createElement('span', { onClick: () => props.onJump(item.seg), style: { cursor: 'pointer' } }, tf(t, 'wNoteOnSeg', { n: item.seg + 1 })),
                          React.createElement('span', { style: { marginLeft: 'auto' } }, String(item.charsBefore) + ' → ' + String(item.charsAfter) + ' ' + t('wWords')),
                        ),
                        item.note === '' ? null : React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginTop: 4 } }, '批注：' + item.note),
                        React.createElement('div', { style: { fontSize: 12.5, marginTop: 6, lineHeight: 1.8, color: C.sub, textDecoration: 'line-through' } }, item.before),
                        React.createElement('div', { style: { fontSize: 12.5, marginTop: 6, lineHeight: 1.8 } }, item.after),
                      ),
                    ),
                    React.createElement(
                      'button',
                      {
                        onClick: props.onAdopt,
                        disabled: props.adopting === true || props.ok !== true,
                        style: btn({
                          marginTop: 10,
                          background: props.ok === true ? TONE.ok : 'transparent',
                          borderColor: props.ok === true ? TONE.ok : C.border,
                          color: props.ok === true ? '#fff' : C.sub,
                          fontSize: 12.5,
                        }),
                      },
                      props.adopting === true ? t('wReviseAdopting') : '✅ ' + t('wReviseAdopt'),
                    ),
                    React.createElement('div', { style: { fontSize: 11, color: C.sub, marginTop: 5 } }, t('wReviseHint')),
                  ),
            ),
      )
    }

    /** 单章详情：左边读正文、右边批注/写作包/微调/设定。 */
    /* ── 禁AI腔六维度：作者本人在工作台里改正文时的实时体检 ──────────────
       规则逐条对应《写小说工作流》第三节与本作品的「作者偏好档案」：
       句式模板 / 词汇套话 / 情绪直给 / 人物失真。
       它是给作者看的提示，不是判卷——猜错了作者直接无视即可。 */

    /** 硬转折与万能过渡：段落衔接该靠情节因果，不靠连词。 */
    const DIAG_TRANS = ['然而', '与此同时', '就在这时', '值得注意的是', '综上所述', '换句话说', '事实上', '不由得', '不禁']
    /** 词汇套话（六维度表点名的那批）。 */
    const DIAG_CLICHE = ['嘴角勾起', '眼底划过', '瞳孔微缩', '喉结滚动', '五味杂陈', '百感交集', '浑身一震', '如坠冰窟', '心头一紧', '眉头微皱', '眉头微微皱起', '目光幽冷', '冷笑', '深吸一口气', '缓缓开口', '淡淡地说']
    /** 情绪直给：直接贴标签，而不是让动作把情绪挣出来。 */
    const DIAG_EMOTION = ['他很难过', '她很震惊', '十分震惊', '非常愤怒', '心中一暖', '心中一惊', '心中一沉', '心中一紧', '感到一丝', '涌起一股', '心生']
    /** 替角色或叙述者解释动机：禁止的写法，让动作自己说话。 */
    const DIAG_EXPLAIN = ['显然', '说明', '这意味着', '正是因为', '就是为了', '故意', '目的是', '原因是', '可见']
    /** 比喻词：单用可以，连用两处就是"比喻堆砌"，是本作品明确否决的写法。 */
    const DIAG_LITERARY = ['仿佛', '宛如', '犹如', '好似', '像是', '似乎']
    /** 四字词连排：三个及以上顿号相连的「XXXX、XXXX、XXXX」。 */
    const DIAG_FOURCHAR = /[\u4e00-\u9fa5]{4}、[\u4e00-\u9fa5]{4}、[\u4e00-\u9fa5]{4}/u

    /** 数一个词在整章里出现几次：同一高频词每章限一次，超过要提示。 */
    const diagCount = (text, needle) => {
      let n = 0
      let i = text.indexOf(needle)
      while (i !== -1) {
        n += 1
        i = text.indexOf(needle, i + needle.length)
      }
      return n
    }

    /** 按空行切段，同时记住每段的起始行号（列表里点了要能跳过去）。 */
    const diagParas = (text) => {
      const parts = String(text).split(/\r?\n/u)
      const out = []
      let buf = []
      let line = 1
      let start = 1
      for (let i = 0; i < parts.length; i += 1) {
        const raw = parts[i]
        if (raw.trim() === '') {
          if (buf.length > 0) {
            out.push({ index: out.length, line: start, text: buf.join('\n') })
            buf = []
          }
          line += 1
          start = line
        } else {
          if (buf.length === 0) start = line
          buf.push(raw)
          line += 1
        }
      }
      if (buf.length > 0) out.push({ index: out.length, line: start, text: buf.join('\n') })
      return out
    }

    /**
     * 跑一遍四类检查，返回逐段的命中。
     * 第一段是章节标题行，跳过——标题里出现「然而」不该报。
     */
    const diagRun = (text) => {
      const paras = diagParas(text)
      const totals = {}
      for (const word of DIAG_CLICHE) {
        const n = diagCount(text, word)
        if (n > 0) totals[word] = n
      }
      const findings = []
      for (const p of paras) {
        if (p.index === 0) continue
        const hits = []
        for (const w of DIAG_TRANS) {
          if (p.text.indexOf(w) !== -1) hits.push({ dim: 'sentence', detail: '硬转折连词「' + w + '」', advice: '段落衔接靠情节因果，删掉它让下一句直接接上' })
        }
        if (/不是[^，。]{1,20}而是/u.test(p.text)) hits.push({ dim: 'sentence', detail: '先否定后转折句式', advice: '改成直陈' })
        for (const w of DIAG_CLICHE) {
          if (p.text.indexOf(w) !== -1) {
            hits.push({ dim: 'word', detail: '「' + w + '」' + (totals[w] > 1 ? '（全章 ' + String(totals[w]) + ' 次）' : ''), advice: '换成这个角色此刻实际做的事' })
          }
        }
        for (const w of DIAG_EMOTION) {
          if (p.text.indexOf(w) !== -1) hits.push({ dim: 'emotion', detail: '直接贴情绪标签「' + w + '」', advice: '情绪由动作挣来，别写判断' })
        }
        for (const w of DIAG_EXPLAIN) {
          if (p.text.indexOf(w) !== -1) hits.push({ dim: 'person', detail: '替角色解释「' + w + '」', advice: '禁止替角色解释动机，让动作自己说话' })
        }
        const lit = DIAG_LITERARY.filter((w) => p.text.indexOf(w) !== -1)
        if (lit.length >= 2) hits.push({ dim: 'word', detail: '比喻词连用 ' + String(lit.length) + ' 处（' + lit.join('、') + '）', advice: '比喻堆砌是这份档案明确否决的写法' })
        if (DIAG_FOURCHAR.test(p.text)) hits.push({ dim: 'word', detail: '四字词连排', advice: '作者已否决：不要用四字词连排描写场景' })
        if (hits.length > 0) findings.push({ para: p.index, line: p.line, preview: p.text.slice(0, 70), hits })
      }
      const total = findings.reduce((a, f) => a + f.hits.length, 0)
      return { findings, total }
    }

    /** 诊断条目的中文标签（四类）。 */
    const DIAG_LABEL = { sentence: 'wDiagSentence', word: 'wDiagWord', emotion: 'wDiagEmotion', person: 'wDiagPerson' }

    /** 标题行也要算字数，所以不能只数段落文本。 */
    const proseChars = (text) => String(text).replace(/\s/gu, '').length

    /** 宿主写回后重算段落数：与宿主 splitSegments 同口径（按空行切）。 */
    const splitClientSegments = (text) => diagParas(text).map((p) => p.text)

    function ChapterDetail(props) {
      const t = props.t
      const chapter = props.chapter
      const [detail, setDetail] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [cursor, setCursor] = useState(0)
      const [panel, setPanel] = useState('notes')
      const [composer, setComposer] = useState(null)
      const [pack, setPack] = useState(null)
      const [packBusy, setPackBusy] = useState(false)
      const [packCopied, setPackCopied] = useState(false)
      const [revise, setRevise] = useState(null)
      const [reviseBusy, setReviseBusy] = useState(false)
      const [adopting, setAdopting] = useState(false)
      const [setupDraft, setSetupDraft] = useState('')
      const [setupDirty, setSetupDirty] = useState(false)
      const [notice, setNotice] = useState('')
      // 改正文：editing 是"在读还是在改"，prose 是编辑缓冲，baseHash 是载入时那一版的指纹。
      // 指纹对不上说明稿件在别处被改过——那时保存必须被拒，不能拿旧内容覆盖新内容。
      const [editing, setEditing] = useState(false)
      const [prose, setProse] = useState('')
      const [proseDirty, setProseDirty] = useState(false)
      const [baseHash, setBaseHash] = useState('')
      const [diag, setDiag] = useState(null)
      const [savingProse, setSavingProse] = useState(false)

      const loadSeqRef = useRef(0)

      const load = useCallback(async () => {
        const seq = loadSeqRef.current + 1
        loadSeqRef.current = seq
        setLoading(true)
        setError('')
        try {
          const data = await postJson('chapter', { chapter })
          if (loadSeqRef.current !== seq) return // 快速换章时，慢响应不许覆盖新章
          setDetail(data)
          setSetupDraft(data.setup === undefined ? '' : data.setup.text)
          setSetupDirty(false)
          // 换章时重置"改正文"这一摊：缓冲、脏标记、指纹、体检结果都跟着这一章走
          setEditing(false)
          setProse(Array.isArray(data.segments) ? data.segments.join('\n\n') : '')
          setProseDirty(false)
          setBaseHash(String(data.textHash === undefined || data.textHash === null ? '' : data.textHash))
          setDiag(null)
          setComposer(null)
          setPack(null)
          setCursor(0)
          // 待采纳的微调稿在磁盘上：切页签回来要能看见它，而不是只剩一个"重新生成"按钮
          // （那是花过模型钱的东西，丢了等于白花）
          setRevise(
            data.pendingDiff === undefined || data.pendingDiff === null
              ? null
              : {
                  ok: data.pendingDiff.ok,
                  problems: data.pendingDiff.problems,
                  warnings: data.pendingDiff.warnings,
                  diff: data.pendingDiff.diff,
                  model: data.pendingDiff.model,
                  used: data.pendingDiff.used,
                  total: data.pendingDiff.used,
                  cached: true,
                  hint: data.pendingDiff.stale === true ? '这一章的正文在生成微调之后被改过：请重新点「按批注微调」。' : '',
                },
          )
        } catch (e) {
          if (loadSeqRef.current === seq) setError(String(e && e.message ? e.message : e))
        } finally {
          if (loadSeqRef.current === seq) setLoading(false)
        }
      }, [chapter])

      useEffect(() => {
        void load()
      }, [load])

      // 体检跟着输入走：每敲一下都全章扫一遍会卡，所以停手 400ms 再扫。
      useEffect(() => {
        if (editing !== true) return undefined
        if (typeof window === 'undefined') return undefined
        const timer = window.setTimeout(() => setDiag(diagRun(prose)), 400)
        return () => window.clearTimeout(timer)
      }, [prose, editing])

      // 读正文也是键盘优先：j/k 走段、A 留批注、Esc 收起批注框
      useEffect(() => {
        if (typeof window === 'undefined' || window.addEventListener === undefined) return undefined
        // 目录选择器开着的时候让位：否则在遮罩后面按 j/k/A 会动光标、开批注框
        if (props.pickerOpen === true) return undefined
        const onKey = (event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return
          if (isTypingTarget(event.target)) {
            if (event.key === 'Escape') setComposer(null)
            return
          }
          const segments = detail !== null && Array.isArray(detail.segments) ? detail.segments : []
          if (event.key === 'j' || event.key === 'J') {
            event.preventDefault()
            setCursor((prev) => Math.min(prev + 1, Math.max(segments.length - 1, 0)))
          } else if (event.key === 'k' || event.key === 'K') {
            event.preventDefault()
            setCursor((prev) => Math.max(prev - 1, 0))
          } else if (event.key === 'a' || event.key === 'A') {
            event.preventDefault()
            setPanel('notes')
            setComposer({ seg: cursor, type: 'ai-tone', note: '' })
          } else if (event.key === 'Escape') {
            setComposer(null)
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      })

      const segments = detail !== null && Array.isArray(detail.segments) ? detail.segments : []
      const notes = detail !== null && Array.isArray(detail.annotations) ? detail.annotations : []
      const openNotes = notes.filter((a) => a.status === 'open')
      const notesAt = (seg) => notes.filter((a) => a.seg === seg)

      const saveComposer = async () => {
        if (composer === null) return
        try {
          const data = await postJson('annotation', {
            chapter,
            action: 'add',
            seg: composer.seg,
            type: composer.type,
            note: composer.note,
            quote: (segments[composer.seg] === undefined ? '' : segments[composer.seg]).slice(0, 60),
          })
          setDetail({ ...detail, annotations: data.list })
          setComposer(null)
          setNotice(data.added ? '批注已保存' : '批注已更新')
          props.onChanged()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      const setNoteStatus = async (id, status) => {
        try {
          const data = await postJson('annotation', { chapter, action: 'update', id, status })
          setDetail({ ...detail, annotations: data.list })
          props.onChanged()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      const deleteNote = async (id) => {
        try {
          const data = await postJson('annotation', { chapter, action: 'remove', id })
          setDetail({ ...detail, annotations: data.list })
          props.onChanged()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      const buildPack = async () => {
        setPackBusy(true)
        setNotice('')
        try {
          const data = await postJson('pack', { chapter })
          setPack(data)
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setPackBusy(false)
        }
      }

      const runRevise = async () => {
        setReviseBusy(true)
        setNotice('')
        setPanel('revise')
        try {
          const data = await postJson('revise', { chapter })
          setRevise(data)
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setReviseBusy(false)
        }
      }

      const adopt = async () => {
        setAdopting(true)
        setNotice('')
        try {
          const data = await postJson('revise-apply', { chapter })
          setNotice(t('wReviseAdopted'))
          setRevise(null)
          await load()
          props.onChanged()
          void data
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setAdopting(false)
        }
      }

      const saveSetup = async () => {
        try {
          await postJson('setup', { chapter, text: setupDraft })
          setNotice(t('wSetupSaved'))
          setSetupDirty(false)
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      /**
       * 保存正文。两道线都在宿主半区，这里只负责把话说清楚：
       * baseHash 是载入那一版的指纹；正文被别处改过时宿主会拒写，这里翻译成人话。
       */
      const saveProse = async () => {
        if (savingProse === true) return
        if (prose.trim() === '') {
          setNotice(t('wEditEmpty'))
          return
        }
        setSavingProse(true)
        try {
          const data = await postJson('text', { chapter, text: prose, baseHash })
          setProseDirty(false)
          setBaseHash(String(data.baseHash === undefined ? '' : data.baseHash))
          setDetail((prev) =>
            prev === null
              ? prev
              : { ...prev, text: data.text, chars: data.chars, segments: splitClientSegments(data.text) },
          )
          setDiag(diagRun(data.text))
          setNotice(t('wEditSaved') + (data.backup === undefined || data.backup === '' ? '' : '　·　' + t('wEditBackup') + '：' + String(data.backup)))
          props.onChanged()
        } catch (e) {
          const m = String(e && e.message ? e.message : e)
          setNotice(m.indexOf('别处被改过') !== -1 ? t('wEditStale') : m)
        } finally {
          setSavingProse(false)
        }
      }

      const panelBtn = (id, label, badge) =>
        React.createElement(
          'button',
          {
            key: id,
            onClick: () => setPanel(id),
            style: {
              border: 'none',
              borderBottom: '2px solid ' + (panel === id ? C.accent : 'transparent'),
              background: 'transparent',
              color: panel === id ? C.text : C.sub,
              fontWeight: panel === id ? 600 : 400,
              fontSize: 12.5,
              padding: '6px 8px',
              cursor: 'pointer',
            },
          },
          label + (badge === undefined || badge === 0 ? '' : ' · ' + String(badge)),
        )

      return React.createElement(
        'div',
        { style: { flex: 1, display: 'flex', minHeight: 0 } },
        React.createElement(
          'div',
          { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' } },
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', borderBottom: '1px solid ' + C.border, background: C.card, flexWrap: 'wrap' } },
            React.createElement('button', { onClick: props.onBack, style: btn({ fontSize: 12 }) }, t('wBack')),
            React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5 } }, detail === null ? '第' + String(chapter) + '章' : detail.title),
            detail === null
              ? null
              : React.createElement(Chip, null, formatChars(detail.chars)),
            openNotes.length > 0 ? React.createElement(Chip, { tone: TONE.warn }, t('wNotes') + ' ' + String(openNotes.length)) : null,
            React.createElement(
              'button',
              {
                onClick: () => {
                  if (editing === true && proseDirty === true && typeof window !== 'undefined' && window.confirm('有未保存的正文改动，切回阅读会丢掉它们。继续？') === false) return
                  if (editing === false && detail !== null) {
                    if (prose.trim() === '') setProse(Array.isArray(detail.segments) ? detail.segments.join('\n\n') : '')
                    setDiag(diagRun(prose))
                  }
                  setEditing(!editing)
                },
                style: btn({ fontSize: 12, background: editing ? C.accent : 'transparent', color: editing ? '#fff' : 'inherit', borderColor: editing ? C.accent : C.border }),
              },
              editing ? '📖 ' + t('wEditOff') : '✏️ ' + t('wEditOn'),
            ),
            notice === '' ? null : React.createElement('span', { style: { fontSize: 11.5, color: C.sub } }, notice),
          ),
          React.createElement(
            'div',
            { style: { flex: 1, overflow: 'auto', padding: '10px 14px' } },
            loading === true
              ? React.createElement(Empty, null, t('wBusy'))
              : error !== ''
                ? React.createElement(Empty, null, t('wError') + '：' + error + '　' + React.createElement('span', { onClick: () => void load(), style: { color: C.accent, cursor: 'pointer' } }, t('wRetry')))
                : editing
                  ? React.createElement(
                      'div',
                      { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
                      React.createElement(
                        'div',
                        { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8, fontSize: 11.5, color: C.sub } },
                        React.createElement('span', null, t('wEditHint')),
                        proseDirty ? React.createElement('span', { style: { color: TONE.warn, fontWeight: 600 } }, t('wEditDirty')) : null,
                        React.createElement(
                          'button',
                          {
                            onClick: () => void saveProse(),
                            disabled: savingProse === true || proseDirty === false,
                            style: btn({
                              fontSize: 12,
                              background: proseDirty === true ? C.accent : 'transparent',
                              borderColor: proseDirty === true ? C.accent : C.border,
                              color: proseDirty === true ? '#fff' : C.sub,
                              opacity: savingProse === true ? 0.6 : 1,
                            }),
                          },
                          '💾 ' + t('wEditSave'),
                        ),
                        React.createElement(
                          'span',
                          null,
                          String(proseChars(prose)) + ' 字 · ' + String(diagParas(prose).length) + ' 段',
                        ),
                      ),
                      React.createElement(
                        'div',
                        { style: { display: 'flex', flex: 1, gap: 10, minHeight: 0 } },
                        React.createElement('textarea', {
                          value: prose,
                          onChange: (event) => {
                            const next = event.target.value
                            setProse(next)
                            setProseDirty(true)
                          },
                          onKeyDown: (event) => {
                            if ((event.metaKey || event.ctrlKey) && (event.key === 's' || event.key === 'S')) {
                              event.preventDefault()
                              void saveProse()
                            }
                          },
                          spellCheck: false,
                          style: {
                            flex: 1,
                            minWidth: 0,
                            resize: 'none',
                            border: '1px solid ' + C.border,
                            borderRadius: 8,
                            padding: '14px 16px',
                            fontSize: 14,
                            lineHeight: 1.95,
                            fontFamily: 'inherit',
                            background: C.card,
                            color: 'inherit',
                            outline: 'none',
                          },
                        }),
                        React.createElement(
                          'div',
                          { style: { width: 268, flexShrink: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 } },
                          React.createElement(
                            'div',
                            { style: { fontSize: 11.5, color: C.sub, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 } },
                            '🔍 ' + t('wEditDiag'),
                            diag === null
                              ? React.createElement('span', { style: { fontWeight: 400 } }, t('wEditDiagNone'))
                              : React.createElement(
                                  'span',
                                  { style: { fontWeight: 400, color: diag.total > 0 ? C.danger : C.ok } },
                                  diag.total > 0 ? String(diag.total) + ' 处' : t('wEditDiagClean'),
                                ),
                          ),
                          diag === null || diag.findings.length === 0
                            ? null
                            : diag.findings.map((f) =>
                                React.createElement(
                                  'div',
                                  {
                                    key: 'df' + String(f.para),
                                    onClick: () => {
                                      setCursor(f.para)
                                      const node = document.querySelector('[data-cseg="' + String(f.para) + '"]')
                                      if (node !== null && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center' })
                                    },
                                    style: { border: '1px solid ' + C.border, borderLeft: '3px solid ' + TONE.error, borderRadius: 6, padding: '6px 8px', fontSize: 11.5, lineHeight: 1.6, cursor: 'pointer' },
                                  },
                                  React.createElement('div', { style: { color: C.sub, marginBottom: 3 } }, '第 ' + String(f.line) + ' 行 · 段 ' + String(f.para + 1)),
                                  React.createElement('div', { style: { opacity: 0.75, marginBottom: 4, wordBreak: 'break-all' } }, f.preview + (f.preview.length >= 70 ? '…' : '')),
                                  ...f.hits.map((h, hi) =>
                                    React.createElement(
                                      'div',
                                      { key: 'dh' + String(hi), style: { marginTop: 2 } },
                                      React.createElement('span', { style: { color: TONE.error, fontWeight: 600, marginRight: 5 } }, t(DIAG_LABEL[h.dim])),
                                      h.detail,
                                      React.createElement('div', { style: { color: C.sub, opacity: 0.85 } }, '→ ' + h.advice),
                                    ),
                                  ),
                                ),
                              ),
                        ),
                      ),
                    )
                  : React.createElement(
                    'div',
                    null,
                    React.createElement(
                      'div',
                      { style: { fontSize: 11.5, color: C.sub, marginBottom: 8 } },
                      'j / k 换段 · A 留批注 · 点段落也能选',
                    ),
                    ...segments.map((text, i) => {
                      const here = notesAt(i)
                      const bar = here.find((a) => a.status === 'open') === undefined ? null : here.find((a) => a.status === 'open')
                      return React.createElement(
                        'div',
                        {
                          key: 'seg' + String(i),
                          'data-cseg': String(i),
                          onClick: () => setCursor(i),
                          onDoubleClick: () => {
                            setPanel('notes')
                            setComposer({ seg: i, type: 'ai-tone', note: '' })
                          },
                          style: {
                            position: 'relative',
                            padding: '7px 10px 7px 14px',
                            marginBottom: 2,
                            borderRadius: 6,
                            borderLeft: '3px solid ' + (bar === null ? 'transparent' : noteTone(bar.type)),
                            background: cursor === i ? C.accent + '14' : 'transparent',
                            fontSize: 14,
                            lineHeight: 1.95,
                            cursor: 'text',
                            userSelect: 'text',
                          },
                        },
                        text,
                        here.length === 0
                          ? null
                          : React.createElement(
                              'div',
                              { style: { marginTop: 4, fontSize: 11.5, color: noteTone(here[0].type), lineHeight: 1.7 } },
                              ...here.map((a) =>
                                React.createElement(
                                  'div',
                                  { key: a.id, style: { opacity: a.status === 'open' ? 1 : 0.5 } },
                                  '💬 ' +
                                    (a.note === ''
                                      ? (() => {
                                          const list = Array.isArray(detail.annotationTypes) ? detail.annotationTypes : []
                                          const hit = list.find((x) => x.id === a.type)
                                          return hit === undefined ? a.type : hit.label
                                        })()
                                      : a.note),
                                ),
                              ),
                            ),
                      )
                    }),
                  ),
          ),
        ),
        React.createElement(
          'div',
          { style: { width: 396, flexShrink: 0, borderLeft: '1px solid ' + C.border, display: 'flex', flexDirection: 'column', background: C.card } },
          React.createElement(
            'div',
            { style: { display: 'flex', gap: 2, padding: '0 10px', borderBottom: '1px solid ' + C.border, flexWrap: 'wrap' } },
            panelBtn('notes', '💬 ' + t('wNotes'), openNotes.length),
            panelBtn('pack', '📦 ' + t('wPack')),
            panelBtn('revise', '✍️ ' + t('wRevise')),
            panelBtn('setup', '📝 ' + t('wSetup')),
          ),
          React.createElement(
            'div',
            { style: { flex: 1, overflow: 'auto', padding: '10px 12px' } },
            panel === 'notes'
              ? React.createElement(NotePanel, {
                  t,
                  annotations: notes,
                  types: detail === null ? [] : detail.annotationTypes,
                  composer,
                  onComposerType: (type) => setComposer({ ...composer, type }),
                  onComposerNote: (note) => setComposer({ ...composer, note }),
                  onComposerSave: () => void saveComposer(),
                  onComposerCancel: () => setComposer(null),
                  onStatus: (id, status) => void setNoteStatus(id, status),
                  onDelete: (id) => void deleteNote(id),
                  onJump: (seg) => {
                    setCursor(seg)
                    const node = document.querySelector('[data-cseg="' + String(seg) + '"]')
                    if (node !== null && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center' })
                  },
                })
              : null,
            panel === 'pack'
              ? React.createElement(PackPanel, {
                  t,
                  pack,
                  busy: packBusy,
                  copied: packCopied,
                  onBuild: () => void buildPack(),
                  onCopied: () => {
                    setPackCopied(true)
                    setTimeout(() => setPackCopied(false), 1600)
                  },
                })
              : null,
            panel === 'revise'
              ? React.createElement(RevisionPanel, {
                  t,
                  result: revise,
                  busy: reviseBusy,
                  adopting,
                  ok: revise === null ? false : revise.ok,
                  openNotes: openNotes.length,
                  onRun: () => void runRevise(),
                  onAdopt: () => void adopt(),
                  onJump: (seg) => {
                    setCursor(seg)
                    const node = document.querySelector('[data-cseg="' + String(seg) + '"]')
                    if (node !== null && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center' })
                  },
                })
              : null,
            panel === 'setup'
              ? React.createElement(
                  'div',
                  null,
                  React.createElement('div', { style: { fontWeight: 600, fontSize: 13 } }, '📝 ' + t('wSetup')),
                  React.createElement('div', { style: { fontSize: 11.5, color: C.sub, margin: '5px 0 8px', lineHeight: 1.7 } }, t('wSetupHint')),
                  React.createElement('textarea', {
                    value: setupDraft,
                    onChange: (e) => {
                      setSetupDraft(e.target.value)
                      setSetupDirty(true)
                    },
                    rows: 18,
                    style: {
                      width: '100%',
                      boxSizing: 'border-box',
                      background: C.bg,
                      color: C.text,
                      border: '1px solid ' + C.border,
                      borderRadius: 8,
                      padding: 9,
                      fontSize: 12.5,
                      lineHeight: 1.8,
                      fontFamily: 'inherit',
                      resize: 'vertical',
                    },
                  }),
                  React.createElement(
                    'div',
                    { style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 } },
                    React.createElement(
                      'button',
                      { onClick: () => void saveSetup(), disabled: setupDirty === false, style: btn({ background: setupDirty ? C.accent : 'transparent', borderColor: setupDirty ? C.accent : C.border, color: setupDirty ? '#fff' : C.sub, fontSize: 12.5 }) },
                      t('wSetupSave'),
                    ),
                    setupDirty === true ? React.createElement('span', { style: { fontSize: 11.5, color: TONE.warn } }, '未保存') : null,
                  ),
                  detail !== null && detail.setup !== undefined
                    ? React.createElement('div', { style: { fontSize: 11, color: C.sub, marginTop: 8, wordBreak: 'break-all' } }, detail.setup.path)
                    : null,
                )
              : null,
          ),
        ),
      )
    }

    /** 情节体检：张力曲线 + 问题清单 + 伏笔欠账。 */
    function PlotView(props) {
      const t = props.t
      const ws = props.ws
      const checks = ws !== null && ws.checks !== undefined && ws.checks !== null ? ws.checks : null
      const plotPart = checks !== null && checks.plot !== null && typeof checks.plot === 'object' ? checks.plot : null
      const ledgerPart = checks !== null && checks.ledger !== null && typeof checks.ledger === 'object' ? checks.ledger : null
      // 形状设防：metrics 可能是 checks.plot.metrics，也可能是被拍平的 checks.plot
      // （历史上这两种都出现过；面板永远不该因为一个字段缺失就把工作台带崩）
      const metrics =
        plotPart === null
          ? null
          : plotPart.metrics !== null && typeof plotPart.metrics === 'object'
            ? plotPart.metrics
            : typeof plotPart.tension !== 'undefined'
              ? plotPart
              : null
      const findings = plotPart !== null && Array.isArray(plotPart.findings) ? plotPart.findings : []
      const ledgerFindings = ledgerPart !== null && Array.isArray(ledgerPart.findings) ? ledgerPart.findings : []
      const ledgerSummary = ledgerPart !== null && ledgerPart.summary !== null && typeof ledgerPart.summary === 'object' ? ledgerPart.summary : null
      const chapters = ws !== null && Array.isArray(ws.chapters) ? ws.chapters : []
      const series = metrics === null || !Array.isArray(metrics.tension) ? [] : metrics.tension
      const scores = chapters
        .filter((c) => c.comment !== undefined && c.comment !== null && c.comment.score !== null && c.comment.score !== undefined)
        .map((c) => ({ chapter: c.chapter, score: c.comment.score }))
      const byLevel = (a, b) =>
        (LEVEL_ORDER[a.level] === undefined ? 3 : LEVEL_ORDER[a.level]) -
        (LEVEL_ORDER[b.level] === undefined ? 3 : LEVEL_ORDER[b.level])
      const sorted = findings.slice().sort(byLevel)
      const ledgerSorted = ledgerFindings.slice().sort(byLevel)
      const jump = (chapter) => {
        if (chapter === null || chapter === undefined) return
        props.onOpenChapter(chapter)
      }
      if (ws === null || ws.found !== true) return React.createElement(Empty, null, t('wNoProjectHint'))
      return React.createElement(
        'div',
        { style: { flex: 1, overflow: 'auto', padding: '12px 18px' } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement('div', { style: { fontWeight: 700, fontSize: 15 } }, '📈 ' + t('wPlot')),
          checks === null ? null : React.createElement(Chip, null, String(checks.at).slice(0, 16).replace('T', ' ') + (checks.cached === true ? ' · 缓存' : '')),
          React.createElement(
            'button',
            { onClick: props.onRunChecks, disabled: props.busy === true, style: btn({ marginLeft: 'auto', fontSize: 12 }) },
            props.busy === true ? t('wPlotRunning') : '🔍 ' + t('wPlotRun'),
          ),
        ),
        React.createElement('div', { style: { color: C.sub, fontSize: 12, margin: '6px 0 12px' } }, t('wPlotHint')),
        ws.outline !== undefined && ws.outline.exists !== true
          ? React.createElement(
              'div',
              { style: { fontSize: 12, color: TONE.warn, marginBottom: 10 } },
              '· ' + t('wPlotOutlineMissing') + '（' + String(ws.outline.path) + '）',
            )
          : null,
        React.createElement(SectionTitle, null, '📉 ' + t('wPlotTension')),
        checks === null
          ? React.createElement(Empty, null, t('wPlotNever'))
          : React.createElement(TensionChart, { t, series, scores, checked: true, onPick: jump }),
        React.createElement(SectionTitle, null, '🧾 ' + t('wPlotFindings') + (sorted.length === 0 ? '' : ' · ' + String(sorted.length))),
        sorted.length === 0
          ? React.createElement(Empty, null, checks === null ? t('wPlotNever') : t('wPlotNone'))
          : React.createElement(
              'div',
              null,
              ...sorted.map((f, i) =>
                React.createElement(
                  'div',
                  {
                    key: 'f' + String(i),
                    style: {
                      border: '1px solid ' + C.border,
                      borderLeft: '3px solid ' + (TONE[f.level] === undefined ? C.sub : TONE[f.level]),
                      borderRadius: 8,
                      padding: '7px 10px',
                      marginBottom: 6,
                      background: C.card,
                    },
                  },
                  React.createElement(
                    'div',
                    { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: C.sub } },
                    React.createElement(Chip, { tone: TONE[f.level] === undefined ? C.sub : TONE[f.level] }, String(f.code)),
                    f.chapter === null || f.chapter === undefined
                      ? null
                      : React.createElement(
                          'span',
                          { onClick: () => jump(f.chapter), style: { cursor: 'pointer', color: C.accent } },
                          '第' + String(f.chapter) + '章',
                        ),
                  ),
                  React.createElement('div', { style: { fontSize: 12.5, marginTop: 4, lineHeight: 1.8 } }, String(f.message)),
                  f.evidence === '' || f.evidence === undefined
                    ? null
                    : React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginTop: 3 } }, '「' + String(f.evidence) + '」'),
                ),
              ),
            ),
        React.createElement(
          SectionTitle,
          null,
          '🧾 ' +
            t('wLedger') +
            (ledgerSummary === null ? '' : ' · ' + String(ledgerSummary.items) + ' ' + t('wLedgerItems')) +
            (ledgerSorted.length === 0 ? '' : ' · ' + String(ledgerSorted.length) + ' ' + t('wIssues')),
        ),
        checks === null
          ? React.createElement(Empty, null, t('wPlotNever'))
          : ledgerSorted.length === 0
            ? React.createElement(Empty, null, t('wPlotNone'))
            : React.createElement(
                'div',
                null,
                ...ledgerSorted.map((f, i) =>
                  React.createElement(
                    'div',
                    {
                      key: 'l' + String(i),
                      style: {
                        border: '1px solid ' + C.border,
                        borderLeft: '3px solid ' + (TONE[f.level] === undefined ? C.sub : TONE[f.level]),
                        borderRadius: 8,
                        padding: '7px 10px',
                        marginBottom: 6,
                        background: C.card,
                      },
                    },
                    React.createElement(
                      'div',
                      { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: C.sub } },
                      React.createElement(Chip, { tone: TONE[f.level] === undefined ? C.sub : TONE[f.level] }, String(f.code)),
                      f.item === '' || f.item === undefined ? null : React.createElement('span', null, String(f.item)),
                      f.chapter === null || f.chapter === undefined
                        ? null
                        : React.createElement(
                            'span',
                            { onClick: () => jump(f.chapter), style: { cursor: 'pointer', color: C.accent } },
                            '第' + String(f.chapter) + '章',
                          ),
                    ),
                    React.createElement('div', { style: { fontSize: 12.5, marginTop: 4, lineHeight: 1.8 } }, String(f.message)),
                  ),
                ),
              ),
        React.createElement(SectionTitle, null, '🪝 ' + t('wPlotDebt')),
        metrics === null || !Array.isArray(metrics.foreshadow) || metrics.foreshadow.length === 0
          ? React.createElement(Empty, null, t('wPlotDebtNone'))
          : React.createElement(
              'table',
              { style: { width: '100%', borderCollapse: 'collapse', fontSize: 12.5 } },
              React.createElement(
                'tbody',
                null,
                ...metrics.foreshadow.map((d, i) =>
                  React.createElement(
                    'tr',
                    { key: 'd' + String(i) },
                    React.createElement('td', { style: { padding: '5px 0', borderBottom: '1px solid ' + C.border } }, String(d.name)),
                    React.createElement(
                      'td',
                      { style: { padding: '5px 0', borderBottom: '1px solid ' + C.border, color: C.sub, textAlign: 'right' } },
                      tf(t, 'wPlotDebtRow', { a: d.plantedChapter, n: d.openChapters }),
                    ),
                  ),
                ),
              ),
            ),
      )
    }

    /** 全书阶段：立项 → … → 完本。产物、门禁、起草都在这里。 */
    function StageView(props) {
      const t = props.t
      const ws = props.ws
      const [stageId, setStageId] = useState('')
      const [draft, setDraft] = useState('')
      const [busy, setBusy] = useState(false)
      const [saving, setSaving] = useState(false)
      const [notice, setNotice] = useState('')
      const [missing, setMissing] = useState([])
      const [target, setTarget] = useState('')
      const stages = ws !== null && ws.stages !== undefined && ws.stages !== null && Array.isArray(ws.stages.stages) ? ws.stages.stages : []
      const current = ws !== null && ws.stages !== undefined && ws.stages !== null ? ws.stages.current : null
      const activeId = stageId === '' ? (current === null || current === undefined ? (stages.length === 0 ? '' : stages[0].id) : current) : stageId
      const active = stages.find((s) => s.id === activeId)

      const generate = async () => {
        setBusy(true)
        setNotice('')
        try {
          const data = await postJson('stage', { action: 'generate', stage: activeId })
          setDraft(data.text === undefined ? '' : data.text)
          setTarget(data.produce === undefined ? '' : data.produce)
          setMissing(Array.isArray(data.missing) ? data.missing : [])
          if (data.hint !== undefined && data.hint !== '') setNotice(String(data.hint))
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy(false)
        }
      }

      /** 读回上次起草（切页签把界面草稿弄丢了时用；产物本来就归档在磁盘上）。 */
      const recall = async () => {
        setBusy(true)
        setNotice('')
        try {
          const data = await postJson('stage', { action: 'recall', stage: activeId })
          setDraft(data.text === undefined ? '' : data.text)
          setTarget(data.produce === undefined ? '' : data.produce)
          setNotice(t('wStageRecalled') + '：' + String(data.archive))
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy(false)
        }
      }

      const save = async () => {
        setSaving(true)
        setNotice('')
        try {
          const data = await postJson('stage', { action: 'save', stage: activeId, text: draft })
          setNotice(t('wStageSaved') + '：' + String(data.savedPath))
          props.onReload()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setSaving(false)
        }
      }

      const setCurrent = async (id) => {
        try {
          await postJson('stage', { action: 'set', stage: id })
          props.onReload()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      if (ws === null || ws.found !== true) return React.createElement(Empty, null, t('wNoProjectHint'))
      return React.createElement(
        'div',
        { style: { flex: 1, overflow: 'auto', padding: '12px 18px' } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement('div', { style: { fontWeight: 700, fontSize: 15 } }, '🧭 ' + t('wStage')),
          ws.stages === undefined || ws.stages === null
            ? null
            : React.createElement(Chip, { tone: TONE.info }, String(ws.stages.done) + '/' + String(ws.stages.total)),
        ),
        React.createElement('div', { style: { color: C.sub, fontSize: 12, margin: '6px 0 12px', lineHeight: 1.8 } }, t('wStageHint')),
        // 老书补票：一步都没齐的时候，红灯会把第一次打开的人劝退，这里先把话说清楚
        stages.length > 0 && stages.filter((x) => x.blocked === true).length >= 2
          ? React.createElement(
              'div',
              { style: { fontSize: 12, color: TONE.warn, lineHeight: 1.8, marginBottom: 10, padding: '7px 10px', border: '1px solid ' + TONE.warn + '44', borderRadius: 8, background: TONE.warn + '10' } },
              '📌 ' + t('wStageBlockedHint') + ' ' + t('wStageBackfill'),
            )
          : null,
        React.createElement(
          'div',
          { style: { display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' } },
          React.createElement(
            'div',
            { style: { flex: '1 1 380px', minWidth: 320 } },
            ...stages.map((stage) =>
              React.createElement(
                'div',
                {
                  key: stage.id,
                  onClick: () => setStageId(stage.id),
                  style: {
                    border: '1px solid ' + (stage.id === activeId ? C.accent : C.border),
                    borderRadius: 10,
                    padding: '9px 11px',
                    marginBottom: 8,
                    background: C.card,
                    cursor: 'pointer',
                  },
                },
                React.createElement(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } },
                  React.createElement('span', { style: { fontSize: 13, fontWeight: 600 } }, stage.name),
                  stage.complete === true
                    ? React.createElement(Chip, { tone: TONE.ok }, '✓ ' + t('wStageOk'))
                    : stage.blocked === true
                      ? React.createElement(Chip, { tone: TONE.error }, t('wStageBlocked'))
                      : React.createElement(Chip, { tone: TONE.warn }, '…'),
                  stage.id === current ? React.createElement(Chip, { tone: TONE.info }, t('wStageCurrent')) : null,
                ),
                React.createElement(
                  'div',
                  { style: { fontSize: 11.5, color: C.sub, marginTop: 5, lineHeight: 1.7 } },
                  ...(Array.isArray(stage.artifacts) ? stage.artifacts : []).map((a) =>
                    React.createElement('div', { key: a.path }, (a.ok === true ? '✓ ' : '· ') + a.label + '　' + a.path + (a.exists === true ? '（' + formatBytes(a.bytes) + '）' : '')),
                  ),
                ),
                ...(Array.isArray(stage.gate) ? stage.gate : []).filter((g) => g.ok !== true).map((g, i) =>
                  React.createElement(
                    'div',
                    { key: 'g' + String(i), style: { fontSize: 11.5, marginTop: 4, color: g.level === 'error' ? TONE.error : TONE.warn } },
                    (g.level === 'error' ? '⛔ ' : '⚠️ ') + g.message,
                  ),
                ),
              ),
            ),
          ),
          React.createElement(
            'div',
            { style: { flex: '1 1 420px', minWidth: 340 } },
            React.createElement(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 13 } }, active === undefined ? '' : active.name),
              React.createElement(
                'button',
                { onClick: () => void generate(), disabled: busy === true, style: btn({ background: busy ? 'transparent' : C.accent, borderColor: busy ? C.border : C.accent, color: busy ? C.sub : '#fff', fontSize: 12 }) },
                busy === true ? t('wStageGenerating') : '✨ ' + t('wStageGenerate'),
              ),
              React.createElement(
                'button',
                { onClick: () => void recall(), disabled: busy === true, style: btn({ fontSize: 12 }) },
                '↻ ' + t('wStageRecall'),
              ),
              active === undefined || active.id === current ? null : React.createElement('button', { onClick: () => void setCurrent(active.id), style: btn({ fontSize: 12 }) }, t('wStageNext')),
            ),
            target === ''
              ? null
              : React.createElement('div', { style: { fontSize: 11, color: C.sub, marginTop: 6, wordBreak: 'break-all' } }, t('wStageTarget') + '：' + target),
            missing.length === 0
              ? null
              : React.createElement(
                  'div',
                  { style: { fontSize: 11.5, color: TONE.warn, marginTop: 6, lineHeight: 1.7 } },
                  t('wStageMissing') + '：' + missing.join('、'),
                ),
            notice === '' ? null : React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginTop: 6 } }, notice),
            React.createElement('textarea', {
              value: draft,
              onChange: (e) => setDraft(e.target.value),
              rows: 18,
              placeholder: t('wStageDraft'),
              style: {
                width: '100%',
                boxSizing: 'border-box',
                marginTop: 8,
                background: C.bg,
                color: C.text,
                border: '1px solid ' + C.border,
                borderRadius: 8,
                padding: 9,
                fontSize: 12.5,
                lineHeight: 1.85,
                fontFamily: 'inherit',
                resize: 'vertical',
              },
            }),
            React.createElement(
              'button',
              { onClick: () => void save(), disabled: draft.trim() === '' || saving === true, style: btn({ marginTop: 8, background: draft.trim() === '' ? 'transparent' : TONE.ok, borderColor: draft.trim() === '' ? C.border : TONE.ok, color: draft.trim() === '' ? C.sub : '#fff', fontSize: 12.5 }) },
              saving === true ? '…' : '💾 ' + t('wStageSave'),
            ),
          ),
        ),
      )
    }

    /**
     * 开新章向导：抽卡缺的那一环。
     *
     * 四步，每一步都能停下来改：
     *   ① 这一章要写什么（+ 要几个方向）
     *   ② 方向清单（可改可删可勾）
     *   ③ 一次一篇写候选（看得见进度，能中断、能重来某一篇）
     *   ④ 合并选中段落 → 写入正文（原稿自动备份）
     */
    function NewChapterWizard(props) {
      const t = props.t
      const [chapter, setChapter] = useState(props.chapter)
      const [step, setStep] = useState('setup')
      const [wstatus, setWstatus] = useState(null)
      const [setupText, setSetupText] = useState('')
      const [count, setCount] = useState(2)
      const [extra, setExtra] = useState('')
      const [directions, setDirections] = useState([])
      const [picked, setPicked] = useState({})
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState('')
      const [results, setResults] = useState([])
      const [progress, setProgress] = useState({ done: 0, total: 0, current: '' })
      const [mergeInfo, setMergeInfo] = useState(null)
      const [versionName, setVersionName] = useState('合并稿')
      const [finalText, setFinalText] = useState('')
      const [quick, setQuick] = useState(true)
      const abortRef = useRef(false)

      const loadStatus = useCallback(
        async (n) => {
          setBusy('status')
          setNotice('')
          try {
            const data = await postJson('newchapter', { action: 'status', chapter: n })
            setWstatus(data)
            setSetupText(data.setup === undefined ? '' : data.setup.text)
          } catch (e) {
            setNotice(String(e && e.message ? e.message : e))
          } finally {
            setBusy('')
          }
        },
        [],
      )

      useEffect(() => {
        void loadStatus(chapter)
      }, [chapter, loadStatus])

      // 卸载即中止在途的"写候选"循环：切页签/关工作台都会卸载本组件，
      // 循环若不中止就会继续一篇篇烧模型，而且「停一下」按钮已经消失。
      useEffect(() => () => {
        abortRef.current = true
      }, [])

      const runDirections = async () => {
        setBusy('directions')
        setNotice('')
        try {
          if (setupText.trim() !== '') await postJson('setup', { chapter, text: setupText })
          const data = await postJson('newchapter', { action: 'directions', chapter, extra, count: quick ? 2 : count, mode: quick ? 'quick' : 'chapter' })
          setDirections(data.directions)
          const next = {}
          for (const d of data.directions) next[d.index] = true
          setPicked(next)
          setStep('directions')
          if (Array.isArray(data.packWarnings)) for (const w of data.packWarnings) setNotice(String(w))
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy('')
        }
      }

      const runDrafts = async () => {
        const list = directions.filter((d) => picked[d.index] !== false)
        if (list.length === 0) {
          setNotice(t('wNcPickOne'))
          return
        }
        abortRef.current = false
        setStep('draft')
        setResults([])
        setProgress({ done: 0, total: list.length, current: '' })
        setNotice('')
        for (let i = 0; i < list.length; i += 1) {
          if (abortRef.current) break
          const index = directions.indexOf(list[i])
          setProgress({ done: i, total: list.length, current: list[i].name })
          try {
            const data = await postJson('newchapter', {
              action: 'draft',
              chapter,
              index,
              direction: list[i],
              directions,
              setupText,
              mode: quick ? 'quick' : 'chapter',
            })
            setResults((prev) => [...prev, { ...data, name: list[i].name }])
            if (data.warning !== undefined && data.warning !== '') setNotice(String(data.warning))
          } catch (e) {
            setResults((prev) => [...prev, { file: '', name: list[i].name, error: String(e && e.message ? e.message : e), chars: 0 }])
          }
        }
        setProgress((p) => ({ ...p, done: list.length, current: '' }))
        void loadStatus(chapter)
      }

      const toCards = async () => {
        if (wstatus !== null && wstatus.candidatesDir !== undefined) props.onGoCards(wstatus.candidatesDir)
      }

      const buildMerge = async (picks) => {
        setBusy('merge')
        setNotice('')
        try {
          const data = await postJson('newchapter', { action: 'merge', chapter, picks, versionName })
          setMergeInfo(data)
          setFinalText(data.text)
          setStep('merge')
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy('')
        }
      }

      const refreshPicks = async () => {
        setBusy('picks')
        setNotice('')
        try {
          const data = await postJson('newchapter', { action: 'status', chapter })
          setWstatus(data)
          if (Array.isArray(data.picks) && data.picks.length > 0) await buildMerge(data.picks)
          else setNotice(t('wNcNoPicks'))
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy('')
        }
      }

      const movePick = async (picks, i, delta) => {
        const next = [...picks]
        const j = i + delta
        if (j < 0 || j >= next.length) return
        const tmp = next[i]
        next[i] = next[j]
        next[j] = tmp
        await buildMerge(next)
      }

      const setReason = async (picks, i, reason) => {
        const next = picks.map((p, k) => (k === i ? { ...p, reason } : p))
        // 只改这一行：曾经漏了 k === i，结果给第 3 段写原因时整张表都显示同一句
        // （纯显示错数据），而且 picks 没同步，重排/重新合并后写的原因还会消失。
        setMergeInfo({
          ...mergeInfo,
          picks: next,
          rows: (mergeInfo.rows === undefined ? [] : mergeInfo.rows).map((row, k) => (k === i ? { ...row, reason } : row)),
        })
        try {
          await postJson('marks', { file: picks[i].file, index: picks[i].index, mark: 'good', reason })
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        }
      }

      const writeFinal = async () => {
        setBusy('final')
        setNotice('')
        try {
          const data = await postJson('newchapter', { action: 'finalize', chapter, text: finalText })
          setNotice(t('wNcWritten') + '：' + String(data.path) + (data.backupPath === '' ? '' : '（原稿已备份）'))
          props.onDone()
        } catch (e) {
          setNotice(String(e && e.message ? e.message : e))
        } finally {
          setBusy('')
        }
      }

      const stepBtn = (id, label) =>
        React.createElement(
          'div',
          {
            style: {
              fontSize: 12,
              padding: '3px 9px',
              borderRadius: 999,
              border: '1px solid ' + (step === id ? C.accent : C.border),
              color: step === id ? '#fff' : C.sub,
              background: step === id ? C.accent : 'transparent',
              whiteSpace: 'nowrap',
            },
          },
          label,
        )

      const box = { background: C.card, border: '1px solid ' + C.border, borderRadius: 10, padding: 12, marginBottom: 10 }
      const label = { fontSize: 12, color: C.sub, marginBottom: 5 }
      const area = {
        width: '100%',
        boxSizing: 'border-box',
        background: C.bg,
        color: C.text,
        border: '1px solid ' + C.border,
        borderRadius: 8,
        padding: 9,
        fontSize: 12.5,
        lineHeight: 1.8,
        fontFamily: 'inherit',
        resize: 'vertical',
      }

      const stepBar = React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 } },
        stepBtn('setup', '① ' + t('wNcStepSetup')),
        stepBtn('directions', '② ' + t('wNcStepDirections')),
        stepBtn('draft', '③ ' + t('wNcStepDraft')),
        stepBtn('merge', '④ ' + t('wNcStepMerge')),
      )

      const noticeLine =
        notice === ''
          ? null
          : React.createElement('div', { style: { fontSize: 12, color: TONE.warn, margin: '6px 0', lineHeight: 1.7 } }, notice)

      const setupStep = React.createElement(
        'div',
        null,
        React.createElement('div', { style: box },
          React.createElement('div', { style: label }, t('wNcChapter')),
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            React.createElement('input', {
              type: 'number',
              value: chapter,
              min: 1,
              onChange: (e) => {
                // 清空输入框时 Number('') = 0，会让宿主报"chapter 必须是从 1 开始的整数"；
                // 只在解析出正整数时才更新，剩下的交给输入框自己显示。
                const n = Number(e.target.value)
                if (Number.isInteger(n) && n >= 1) setChapter(n)
              },
              style: { ...area, width: 90, resize: 'none' },
            }),
            wstatus !== null && wstatus.suggestedChapter !== undefined
              ? React.createElement('button', { onClick: () => setChapter(wstatus.suggestedChapter), style: btn({ fontSize: 12 }) }, t('wNcUseNext') + ' ' + String(wstatus.suggestedChapter))
              : null,
            wstatus !== null && wstatus.hasText === true ? React.createElement(Chip, { tone: TONE.warn }, t('wNcHasText') + ' ' + formatChars(wstatus.chars)) : null,
            wstatus !== null && wstatus.candidateCount > 0 ? React.createElement(Chip, { tone: TONE.info }, t('wNcHasCandidates') + ' ' + String(wstatus.candidateCount)) : null,
          ),
        ),
        React.createElement('div', { style: box },
          React.createElement('div', { style: label }, t('wNcWhat')),
          wstatus !== null && wstatus.outlineNode !== null && wstatus.outlineNode !== undefined
            ? React.createElement(
                'div',
                { style: { fontSize: 12, color: C.sub, marginBottom: 6, lineHeight: 1.7 } },
                t('wNcFromOutline') + '：' + [wstatus.outlineNode.goal, wstatus.outlineNode.conflict, wstatus.outlineNode.turn].filter((x) => x !== '' && x !== undefined).join('　/　'),
              )
            : null,
          React.createElement('textarea', { value: setupText, onChange: (e) => setSetupText(e.target.value), rows: 8, style: area }),
        ),
        React.createElement('div', { style: box },
          React.createElement('label', { style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 } },
            React.createElement('input', { type: 'checkbox', checked: quick, disabled: busy !== '' || progress.current !== '', onChange: (e) => { setQuick(e.target.checked); setDirections([]); setPicked({}) } }),
            t('wNcQuick'),
          ),
          React.createElement('div', { style: { fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.7 } }, t('wNcQuickHint')),
          React.createElement('div', { style: { fontSize: 12, color: C.sub, marginTop: 8, overflowWrap: 'anywhere', lineHeight: 1.7 } },
            wstatus !== null && typeof wstatus.profilePath === 'string' && wstatus.profilePath !== ''
              ? t('wNcProfileSource') + '：' + wstatus.profilePath
              : t('wNcProfileEmpty'),
          ),
        ),
        React.createElement('div', { style: box },
          React.createElement('div', { style: label }, t('wNcCount')),
          React.createElement(
            'div',
            { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            React.createElement('input', { type: 'number', value: quick ? 2 : count, min: 2, max: 16, disabled: quick || busy !== '' || progress.current !== '', onChange: (e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 2 && n <= 16) setCount(n) }, style: { ...area, width: 90, resize: 'none' } }),
            React.createElement('span', { style: { fontSize: 11.5, color: C.sub } }, t('wNcCountHint')),
          ),
          React.createElement('div', { style: { ...label, marginTop: 10 } }, t('wNcExtra')),
          React.createElement('textarea', { value: extra, onChange: (e) => setExtra(e.target.value), rows: 3, placeholder: t('wNcExtraHint'), style: area }),
        ),
        React.createElement(
          'button',
          { onClick: () => void runDirections(), disabled: busy !== '', style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontSize: 12.5 }) },
          busy === 'directions' ? t('wNcThinking') : '✨ ' + t('wNcMakeDirections'),
        ),
        noticeLine,
      )

      const directionsStep = React.createElement(
        'div',
        null,
        React.createElement('div', { style: { color: C.sub, fontSize: 12, lineHeight: 1.8, marginBottom: 8 } }, t('wNcDirectionsHint')),
        ...directions.map((d, i) =>
          React.createElement(
            'div',
            { key: 'd' + String(i), style: { ...box, display: 'flex', gap: 9, alignItems: 'flex-start' } },
            React.createElement('input', {
              type: 'checkbox',
              checked: picked[d.index] !== false,
              onChange: (e) => setPicked({ ...picked, [d.index]: e.target.checked }),
              style: { marginTop: 3 },
            }),
            React.createElement(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              React.createElement(
                'div',
                { style: { display: 'flex', gap: 7, alignItems: 'center' } },
                React.createElement(Chip, { tone: C.accent }, DRAFT_LETTER(d.index)),
                React.createElement('input', {
                  value: d.name,
                  onChange: (e) => setDirections(directions.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))),
                  style: { ...area, flex: 1, resize: 'none', padding: '4px 7px' },
                }),
              ),
              React.createElement('textarea', {
                value: d.detail,
                rows: 2,
                onChange: (e) => setDirections(directions.map((x, k) => (k === i ? { ...x, detail: e.target.value } : x))),
                style: { ...area, marginTop: 6 },
              }),
            ),
            React.createElement(
              'button',
              { onClick: () => setDirections(directions.filter((x, k) => k !== i)), style: btn({ padding: '2px 7px', fontSize: 12 }) },
              '✕',
            ),
          ),
        ),
        React.createElement(
          'div',
          { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
          React.createElement(
            'button',
            { onClick: () => void runDrafts(), disabled: busy !== '', style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontSize: 12.5 }) },
            '✍️ ' + t('wNcWriteCandidates') + '（' + String(directions.filter((d) => picked[d.index] !== false).length) + '）',
          ),
          React.createElement('button', { onClick: () => void runDirections(), disabled: busy !== '', style: btn({ fontSize: 12.5 }) }, '↻ ' + t('wNcRemakeDirections')),
          React.createElement('button', { onClick: () => setStep('setup'), style: btn({ fontSize: 12.5 }) }, '← ' + t('wNcBack')),
        ),
        noticeLine,
      )

      const draftStep = React.createElement(
        'div',
        null,
        React.createElement(
          'div',
          { style: box },
          React.createElement(
            'div',
            { style: { fontSize: 13, fontWeight: 600 } },
            progress.current === ''
              ? t('wNcDraftDone') + '（' + String(results.length) + '/' + String(progress.total) + '）'
              : t('wNcDrafting') + ' ' + String(progress.done + 1) + '/' + String(progress.total) + ' · ' + progress.current,
          ),
          React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginTop: 5, lineHeight: 1.7 } }, t('wNcDraftHint')),
          React.createElement('div', { style: { fontSize: 12, color: C.sub, marginTop: 8, lineHeight: 1.7 } }, t('wNcNextTry')),
          progress.current !== ''
            ? React.createElement('button', { onClick: () => (abortRef.current = true), style: btn({ marginTop: 8, fontSize: 12 }) }, t('wNcStop'))
            : null,
        ),
        ...results.map((r, i) =>
          React.createElement(
            'div',
            { key: 'r' + String(i), style: { ...box, display: 'flex', gap: 8, alignItems: 'center' } },
            React.createElement(Chip, { tone: r.error === undefined ? TONE.ok : TONE.error }, r.error === undefined ? '✓' : '✗'),
            React.createElement('span', { style: { fontSize: 12.5, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, String(r.name)),
            r.error === undefined
              ? React.createElement('span', { style: { fontSize: 11.5, color: C.sub } }, formatChars(r.chars === undefined ? 0 : r.chars) + ' · ' + String(r.file))
              : React.createElement('span', { style: { fontSize: 11.5, color: TONE.error } }, String(r.error).slice(0, 60)),
          ),
        ),
        React.createElement(
          'div',
          { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
          React.createElement(
            'button',
            {
              onClick: () => void toCards(),
              disabled: wstatus === null || results.filter((r) => r.error === undefined).length === 0,
              style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontSize: 12.5 }),
            },
            '🎴 ' + t('wNcGoCards'),
          ),
          React.createElement('button', { onClick: () => void refreshPicks(), disabled: busy !== '', style: btn({ fontSize: 12.5 }) }, '④ ' + t('wNcStepMerge')),
          React.createElement('button', { onClick: () => setStep('directions'), style: btn({ fontSize: 12.5 }) }, '← ' + t('wNcBack')),
        ),
        noticeLine,
      )

      const rows = mergeInfo === null || !Array.isArray(mergeInfo.rows) ? [] : mergeInfo.rows
      const picks = mergeInfo === null || !Array.isArray(mergeInfo.picks) ? [] : mergeInfo.picks
      const mergeStep = React.createElement(
        'div',
        null,
        React.createElement('div', { style: { color: C.sub, fontSize: 12, lineHeight: 1.8, marginBottom: 8 } }, t('wNcMergeHint')),
        mergeInfo === null
          ? React.createElement(Empty, null, t('wNcNoMerge'))
          : React.createElement(
              'div',
              null,
              React.createElement(
                'div',
                { style: box },
                React.createElement(
                  'div',
                  { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
                  React.createElement(Chip, { tone: TONE.info }, String(rows.length) + ' ' + t('wNcPicks')),
                  React.createElement(Chip, { tone: mergeInfo.gaps > 0 ? TONE.warn : TONE.ok }, String(mergeInfo.gaps) + ' ' + t('wNcGaps')),
                  React.createElement(Chip, null, formatChars(mergeInfo.chars)),
                  React.createElement('input', {
                    value: versionName,
                    onChange: (e) => setVersionName(e.target.value),
                    style: { ...area, width: 160, resize: 'none', padding: '4px 7px' },
                  }),
                  React.createElement('button', { onClick: () => void refreshPicks(), style: btn({ fontSize: 12 }) }, '↻ ' + t('wRefresh')),
                ),
              ),
              React.createElement(
                'table',
                { style: { width: '100%', borderCollapse: 'collapse', fontSize: 12 } },
                React.createElement(
                  'thead',
                  null,
                  React.createElement(
                    'tr',
                    null,
                    ...['#', t('wPackSource'), t('wNcPickContent'), t('wNcPickReason'), t('wPackChars'), ''].map((h, i) =>
                      React.createElement(
                        'th',
                        { key: 'h' + String(i), style: { textAlign: 'left', padding: '5px 6px', fontSize: 11, color: C.sub, fontWeight: 500, borderBottom: '1px solid ' + C.border } },
                        h,
                      ),
                    ),
                  ),
                ),
                React.createElement(
                  'tbody',
                  null,
                  ...rows.map((row, i) =>
                    React.createElement(
                      'tr',
                      { key: 'p' + String(i) },
                      React.createElement('td', { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border, color: C.sub } }, String(i + 1)),
                      React.createElement('td', { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border, whiteSpace: 'nowrap' } }, row.source),
                      React.createElement('td', { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border, color: C.sub } }, String(row.preview).slice(0, 34)),
                      React.createElement(
                        'td',
                        { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border } },
                        React.createElement('input', {
                          value: row.reason === undefined ? '' : row.reason,
                          placeholder: t('wNcReasonPlaceholder'),
                          onChange: (e) => void setReason(picks, i, e.target.value),
                          style: { ...area, resize: 'none', padding: '3px 6px' },
                        }),
                      ),
                      React.createElement('td', { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border, color: C.sub } }, String(row.chars)),
                      React.createElement(
                        'td',
                        { style: { padding: '5px 6px', borderBottom: '1px solid ' + C.border, whiteSpace: 'nowrap' } },
                        React.createElement('span', { onClick: () => void movePick(picks, i, -1), style: { cursor: 'pointer', color: C.sub, marginRight: 6 } }, '↑'),
                        React.createElement('span', { onClick: () => void movePick(picks, i, 1), style: { cursor: 'pointer', color: C.sub } }, '↓'),
                      ),
                    ),
                  ),
                ),
              ),
              mergeInfo.gaps > 0
                ? React.createElement('div', { style: { fontSize: 12, color: TONE.warn, margin: '8px 0', lineHeight: 1.7 } }, '⚠️ ' + t('wNcGapHint'))
                : null,
              React.createElement('div', { style: { ...label, marginTop: 10 } }, t('wNcFinalText')),
              React.createElement('textarea', { value: finalText, onChange: (e) => setFinalText(e.target.value), rows: 14, style: area }),
            ),
        React.createElement(
          'div',
          { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 } },
          React.createElement(
            'button',
            { onClick: () => void writeFinal(), disabled: busy !== '' || finalText.trim() === '', style: btn({ background: finalText.trim() === '' ? 'transparent' : TONE.ok, borderColor: finalText.trim() === '' ? C.border : TONE.ok, color: finalText.trim() === '' ? C.sub : '#fff', fontSize: 12.5 }) },
            busy === 'final' ? '…' : '✅ ' + t('wNcWriteFinal'),
          ),
          React.createElement('button', { onClick: () => void refreshPicks(), disabled: busy !== '', style: btn({ fontSize: 12.5 }) }, '↻ ' + t('wNcRebuild')),
          mergeInfo !== null && mergeInfo.mergeDocPath !== undefined
            ? React.createElement('span', { style: { fontSize: 11.5, color: C.sub, alignSelf: 'center' } }, t('wNcRecord') + '：' + String(mergeInfo.mergeDocPath))
            : null,
        ),
        noticeLine,
      )

      return React.createElement(
        'div',
        { style: { flex: 1, overflow: 'auto', padding: '12px 18px' } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement('button', { onClick: props.onBack, style: btn({ fontSize: 12 }) }, t('wBack')),
          React.createElement('div', { style: { fontWeight: 700, fontSize: 15 } }, '✍️ ' + t('wNcTitle')),
        ),
        React.createElement('div', { style: { color: C.sub, fontSize: 12, margin: '6px 0 12px', lineHeight: 1.85 } }, t('wNcIntro')),
        stepBar,
        step === 'setup' ? setupStep : null,
        step === 'directions' ? directionsStep : null,
        step === 'draft' ? draftStep : null,
        step === 'merge' ? mergeStep : null,
      )
    }

    function DirPicker(props) {
      const { t, current, getWs, onPick, onClose } = props
      const [listing, setListing] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [showHidden, setShowHidden] = useState(false)
      const [recents, setRecents] = useState(readRecents)
      const [recommended, setRecommended] = useState(null)
      const [scanning, setScanning] = useState(false)
      const [counts, setCounts] = useState({})
      const [manual, setManual] = useState(false)
      const [draft, setDraft] = useState(typeof current === 'string' ? current : '')
      const [picking, setPicking] = useState(false)
      const seq = React.useRef(0)
      const annotateOff = React.useRef(false)

      // 宿主半区较新时才有 /annotate：给每个子目录回候选稿篇数，没有就静默降级
      const annotate = useCallback(async (data) => {
        if (annotateOff.current || data === null || !Array.isArray(data.entries)) return
        const paths = data.entries.map((e) => e.path).slice(0, 60)
        if (paths.length === 0) return
        try {
          const res = await fetchApi('annotate', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paths }),
          })
          if (!res.ok) {
            annotateOff.current = true
            return
          }
          const out = await res.json()
          if (out !== null && typeof out.counts === 'object' && out.counts !== null) {
            setCounts((prev) => ({ ...prev, ...out.counts }))
          }
        } catch {
          annotateOff.current = true
        }
      }, [])

      const browse = useCallback(
        async (target) => {
          const ws = getWs()
          if (ws === undefined || ws === null || typeof ws.listDirectory !== 'function') {
            setError(t('noBrowse'))
            setLoading(false)
            setManual(true)
            return
          }
          const mine = seq.current + 1
          seq.current = mine
          setLoading(true)
          setError('')
          try {
            const data =
              target === undefined || target === null || target === ''
                ? await ws.listDirectory()
                : await ws.listDirectory(target)
            if (seq.current !== mine) return
            setListing(data)
            void annotate(data)
          } catch (e) {
            if (seq.current !== mine) return
            setError(String(e && e.message ? e.message : e))
          } finally {
            if (seq.current === mine) setLoading(false)
          }
        },
        [annotate, getWs, t],
      )

      /** 当前会话所在的作品目录——第一次打开时从这儿起步，比主目录近得多。 */
      const workspacePath = useCallback(() => {
        const ws = getWs()
        if (ws === undefined || ws === null || ws.list === undefined) return ''
        try {
          const snap = ws.list.getSnapshot()
          const items = snap !== null && snap !== undefined && Array.isArray(snap.items) ? snap.items : []
          const recent = items.find((w) => (w.workspaceId ?? w.id) === snap.recentWorkspaceId)
          const pick = recent === undefined ? items[0] : recent
          return pick !== undefined && typeof pick.path === 'string' ? pick.path : ''
        } catch {
          return ''
        }
      }, [getWs])

      /** 拉一次「推荐目录」。刚抽完新一轮候选时可手动重扫（宿主侧有 5 秒缓存）。 */
      const scan = useCallback(async () => {
        setScanning(true)
        try {
          const res = await fetchApi('discover', { headers: { accept: 'application/json' } })
          const data = res.ok ? await res.json() : null
          // 宿主半区还没升级时，未知路径会回 SPA 的 HTML（200 但不是 JSON）：
          // dirsFromDiscover 一律收敛成数组，UI 显示"自己挑"，而不是永远转圈。
          setRecommended(dirsFromDiscover(data))
        } catch {
          setRecommended([])
        } finally {
          setScanning(false)
        }
      }, [])

      useEffect(() => {
        let alive = true
        const start = async () => {
          await scan()
          if (!alive) return
          await browse(typeof current === 'string' && current !== '' ? current : workspacePath())
        }
        void start()
        return () => {
          alive = false
        }
      }, [browse, current, scan, workspacePath])

      const home = listing !== null && typeof listing.home === 'string' ? listing.home : ''
      const entries = listing !== null && Array.isArray(listing.entries) ? listing.entries : []
      const visible = entries.filter((e) => showHidden || e.hidden !== true)
      const crumbs = listing !== null && Array.isArray(listing.crumbs) ? listing.crumbs : []
      const trail = crumbs.length > 5 ? crumbs.slice(-5) : crumbs
      const listed = listing !== null && typeof listing.path === 'string' ? listing.path : ''
      const wsPath = workspacePath()
      const countOf = (path) => (typeof counts[path] === 'number' ? counts[path] : 0)

      const choose = async (path) => {
        if (typeof path !== 'string' || path.trim() === '') return
        const clean = path.trim()
        setPicking(true)
        setRecents(rememberDir(clean))
        await onPick(clean)
        setPicking(false)
      }

      const rowStyle = {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        textAlign: 'left',
        padding: '7px 10px',
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        cursor: 'pointer',
        borderRadius: 8,
        fontSize: 13,
        lineHeight: 1.5,
      }
      const dirRow = (opts) =>
        React.createElement(
          'button',
          {
            key: opts.key,
            onClick: opts.onClick,
            title: opts.title === undefined ? opts.label : opts.title,
            disabled: picking,
            style: { ...rowStyle, background: opts.strong === true ? 'rgba(10,132,255,0.08)' : 'transparent' },
            onMouseEnter: (e) => {
              e.currentTarget.style.background = 'rgba(10,132,255,0.12)'
            },
            onMouseLeave: (e) => {
              e.currentTarget.style.background = opts.strong === true ? 'rgba(10,132,255,0.08)' : 'transparent'
            },
          },
          React.createElement('span', { style: { flexShrink: 0, opacity: 0.8 } }, opts.icon === undefined ? '📁' : opts.icon),
          React.createElement(
            'span',
            { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
            opts.label,
          ),
          opts.badge === undefined || opts.badge === null
            ? null
            : React.createElement(
                'span',
                {
                  style: {
                    flexShrink: 0,
                    fontSize: 11,
                    padding: '1px 7px',
                    borderRadius: 99,
                    border: '1px solid ' + C.border,
                    color: C.sub,
                    whiteSpace: 'nowrap',
                  },
                },
                opts.badge,
              ),
        )
      const sectionTitle = (text) =>
        React.createElement(
          'div',
          { style: { margin: '12px 0 2px', fontSize: 11, fontWeight: 700, letterSpacing: 0.3, color: C.sub } },
          text,
        )

      const sections = []

      // ① 推荐：宿主半区扫出来的、真的装着候选稿的目录
      sections.push(
        React.createElement(
          'div',
          { key: 'rec-head', style: { display: 'flex', alignItems: 'center', gap: 8 } },
          sectionTitle(t('recommended')),
          React.createElement('div', { style: { flex: 1 } }),
          React.createElement(
            'button',
            { onClick: () => void scan(), disabled: scanning, style: btn({ fontSize: 11, padding: '1px 8px', color: C.sub }) },
            scanning ? t('scanning') : t('rescan'),
          ),
        ),
      )
      if (recommended === null) {
        sections.push(React.createElement('div', { key: 'rec-wait', style: { fontSize: 12, color: C.sub, padding: '4px 10px' } }, t('scanning')))
      } else if (recommended.length === 0) {
        sections.push(React.createElement('div', { key: 'rec-none', style: { fontSize: 12, color: C.sub, padding: '4px 10px' } }, t('noRecommend')))
      } else {
        for (const dir of recommended.slice(0, 12)) {
          sections.push(
            dirRow({
              key: 'rec-' + dir.path,
              icon: '🎴',
              label: shortPath(dir.rel === '' ? dir.path : dir.rel, 40),
              title: dir.path,
              badge: dir.count + ' ' + t('draftUnit'),
              strong: dir.path === current,
              onClick: () => void choose(dir.path),
            }),
          )
        }
      }

      // ② 最近使用：localStorage，纯客户端，第二次来就是一次点击
      if (recents.length > 0) {
        sections.push(
          React.createElement(
            'div',
            { key: 'recent-head', style: { display: 'flex', alignItems: 'center', gap: 8 } },
            sectionTitle(t('recent')),
            React.createElement('div', { style: { flex: 1 } }),
            React.createElement(
              'button',
              {
                onClick: () => {
                  try {
                    window.localStorage.removeItem(RECENT_KEY)
                  } catch {
                    // 忽略：清不掉就只是留着几行记录
                  }
                  setRecents([])
                },
                style: btn({ fontSize: 11, padding: '1px 8px', color: C.sub }),
              },
              t('clearRecent'),
            ),
          ),
        )
        for (const path of recents) {
          sections.push(
            dirRow({
              key: 'recent-' + path,
              icon: '🕘',
              label: shortPath(path, 48),
              title: path,
              strong: path === current,
              onClick: () => void choose(path),
            }),
          )
        }
      }

      // ③ 浏览：面包屑 + 子目录。列目录走平台 RPC，本插件不碰文件系统
      sections.push(sectionTitle(t('browse')))
      sections.push(
        React.createElement(
          'div',
          { key: 'browse-head', style: { display: 'flex', alignItems: 'center', gap: 6, padding: '2px 6px', flexWrap: 'wrap' } },
          React.createElement(
            'button',
            {
              onClick: () => void browse(home === '' ? undefined : home),
              style: btn({ fontSize: 11, padding: '1px 8px' }),
              title: t('home'),
            },
            '🏠 ' + t('home'),
          ),
          wsPath === ''
            ? null
            : React.createElement(
                'button',
                {
                  onClick: () => void browse(wsPath),
                  style: btn({ fontSize: 11, padding: '1px 8px' }),
                  title: wsPath,
                },
                '📚 ' + t('workspace'),
              ),
          React.createElement('div', { style: { flex: 1 } }),
          entries.length === 0
            ? null
            : React.createElement(
                'button',
                { onClick: () => setShowHidden(!showHidden), style: btn({ fontSize: 11, padding: '1px 8px' }) },
                showHidden ? t('hideHidden') : t('showHidden'),
              ),
        ),
      )
      sections.push(
        React.createElement(
          'div',
          {
            key: 'crumbs',
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              padding: '4px 8px',
              fontSize: 12,
              overflowX: 'auto',
              whiteSpace: 'nowrap',
              background: 'rgba(127,127,127,0.06)',
              borderRadius: 8,
              margin: '2px 0',
            },
          },
          crumbs.length > 5 ? React.createElement('span', { style: { color: C.sub } }, '… / ') : null,
          ...trail.map((crumb, i) =>
            React.createElement(
              'span',
              { key: 'crumb-' + crumb.path, style: { display: 'inline-flex', alignItems: 'center', gap: 2 } },
              i > 0 || crumbs.length > 5 ? React.createElement('span', { style: { color: C.sub } }, '/') : null,
              React.createElement(
                'button',
                {
                  onClick: () => void browse(crumb.path),
                  title: crumb.path,
                  style: {
                    border: 'none',
                    background: 'transparent',
                    color: i === trail.length - 1 ? C.text : C.sub,
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: i === trail.length - 1 ? 600 : 400,
                    padding: '1px 3px',
                    maxWidth: 150,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  },
                },
                crumb.name === '' ? crumb.path : crumb.name,
              ),
            ),
          ),
        ),
      )
      if (error !== '') {
        sections.push(
          React.createElement(
            'div',
            { key: 'browse-error', style: { fontSize: 12, color: C.danger, padding: '4px 10px' } },
            error,
            React.createElement(
              'button',
              {
                onClick: async () => {
                  const ws = getWs()
                  if (ws === undefined || ws === null || typeof ws.pickDirectory !== 'function') return
                  try {
                    const picked = await ws.pickDirectory()
                    if (typeof picked === 'string' && picked !== '') await choose(picked)
                  } catch (e) {
                    setError(String(e && e.message ? e.message : e))
                  }
                },
                style: btn({ fontSize: 11, padding: '1px 8px', marginLeft: 8 }),
              },
              t('systemPick'),
            ),
          ),
        )
      }
      if (loading) {
        sections.push(React.createElement('div', { key: 'browse-loading', style: { fontSize: 12, color: C.sub, padding: '6px 10px' } }, t('loading')))
      } else if (error === '') {
        if (visible.length === 0) {
          sections.push(React.createElement('div', { key: 'browse-empty', style: { fontSize: 12, color: C.sub, padding: '6px 10px' } }, t('emptyDir')))
        }
        for (const entry of visible) {
          const direct = countOf(entry.path)
          sections.push(
            dirRow({
              key: 'entry-' + entry.path,
              label: entry.name,
              title: entry.path,
              badge: direct > 0 ? direct + ' ' + t('draftUnit') : CANDIDATE_HINT.test(entry.name) ? t('candidateTag') : undefined,
              onClick: () => void browse(entry.path),
            }),
          )
        }
        if (listing !== null && listing.truncated === true) {
          sections.push(React.createElement('div', { key: 'browse-trunc', style: { fontSize: 11, color: C.sub, padding: '4px 10px' } }, t('truncated')))
        }
      }

      return React.createElement(
        'div',
        {
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 950,
            background: 'rgba(0,0,0,0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          },
          onMouseDown: (e) => {
            if (e.target === e.currentTarget) onClose()
          },
        },
        React.createElement(
          'div',
          {
            style: {
              width: 'min(620px, 100%)',
              maxHeight: 'min(580px, 100%)',
              background: C.card,
              color: C.text,
              borderRadius: 14,
              border: '1px solid ' + C.border,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
            },
          },
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '13px 16px 10px',
                borderBottom: '1px solid ' + C.border,
              },
            },
            React.createElement('div', { style: { fontSize: 15, fontWeight: 700 } }, '📁 ' + t('pickDirTitle')),
            React.createElement('div', { style: { flex: 1 } }),
            React.createElement('button', { onClick: onClose, style: btn({ fontSize: 14, padding: '2px 10px' }) }, '✕'),
          ),
          React.createElement('div', { style: { flex: 1, overflow: 'auto', padding: '4px 12px 12px' } }, ...sections),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '11px 16px',
                borderTop: '1px solid ' + C.border,
                background: 'rgba(127,127,127,0.05)',
              },
            },
            React.createElement(
              'button',
              {
                onClick: () => void choose(listed),
                disabled: picking || listed === '',
                style: btn({
                  background: C.accent,
                  borderColor: C.accent,
                  color: '#fff',
                  fontWeight: 600,
                  padding: '7px 14px',
                  opacity: picking || listed === '' ? 0.5 : 1,
                }),
              },
              t('useDir') + (listed === '' ? '' : '：' + (baseNameOf(listed) === '' ? listed : baseNameOf(listed))),
            ),
            React.createElement('div', { style: { flex: 1 } }),
            React.createElement('button', { onClick: () => setManual(!manual), style: btn({ fontSize: 11, padding: '2px 8px' }) }, manual ? t('manualHide') : t('manual')),
          ),
          manual
            ? React.createElement(
                'div',
                { style: { display: 'flex', gap: 8, padding: '0 16px 12px' } },
                React.createElement('input', {
                  value: draft,
                  placeholder: t('dirPlaceholder'),
                  autoFocus: true,
                  onChange: (e) => setDraft(e.target.value),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter') void choose(draft)
                  },
                  style: {
                    flex: 1,
                    minWidth: 0,
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid ' + C.border,
                    background: 'transparent',
                    color: 'inherit',
                    fontSize: 12,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  },
                }),
                React.createElement('button', { onClick: () => void choose(draft), disabled: picking, style: btn() }, t('manualOk')),
              )
            : null,
        ),
      )
    }

    /**
     * 作者偏好档案面板。这里的契约是：
     * **档案只放能复用的写作规律**（写稿时读它就够），原文退到折叠的「证据摘录」。
     * 规律由「提炼」产生：原文只进一次便宜的辅助调用，产出条目由作者勾选采纳。
     */
    function ProfileView(props) {
      const {
        t,
        state,
        dir,
        busy,
        distill,
        distilling,
        onDistill,
        onAdopt,
        onEvidenceDoc,
        onEvidence,
        onSave,
        onJump,
        onPickDir,
      } = props
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState('')
      const [saving, setSaving] = useState(false)
      const [copied, setCopied] = useState(false)
      const [skipped, setSkipped] = useState({}) // 审阅时取消勾选的条目标号
      const [showEvidence, setShowEvidence] = useState(false)
      const [evidenceText, setEvidenceText] = useState('')
      const [evidenceBusy, setEvidenceBusy] = useState(false)
      const [elapsed, setElapsed] = useState(0)
      // 规律 → 证据：点某条规律后面的「证据」，就地展开它当时是从哪几段来的
      const [prov, setProv] = useState(null)
      const [provPath, setProvPath] = useState('')
      const [provRule, setProvRule] = useState('')

      useEffect(() => {
        if (dir === '') return undefined
        let alive = true
        getJson('rule-evidence')
          .then((data) => {
            if (!alive) return
            setProv(data.index === undefined ? {} : data.index)
            setProvPath(data.path === undefined ? '' : String(data.path))
          })
          .catch(() => {
            // 没有来源文件（老档案）就当没有：不给作者弹错误，也不挡别的功能
            if (alive) setProv({})
          })
        return () => {
          alive = false
        }
      }, [dir, state])

      const profile = state !== null && typeof state.profile === 'string' ? state.profile : ''
      const profilePath =
        state !== null && typeof state.profilePath === 'string' && state.profilePath !== ''
          ? state.profilePath
          : dir === ''
            ? ''
            : dir.replace(/\/+$/, '') + '/.dsh-novel-craft/作者偏好档案.md'
      const updatedAt = state !== null && typeof state.profileUpdatedAt === 'string' ? state.profileUpdatedAt : ''
      const evidencePath =
        state !== null && typeof state.evidencePath === 'string' && state.evidencePath !== ''
          ? state.evidencePath
          : dir === ''
            ? ''
            : dir.replace(/\/+$/, '') + '/.dsh-novel-craft/证据摘录.md'
      const evidenceCount = state !== null && typeof state.evidenceCount === 'number' ? state.evidenceCount : 0
      const evidenceBytes = state !== null && typeof state.evidenceBytes === 'number' ? state.evidenceBytes : 0
      const distillRoute = state !== null && typeof state.distillRoute === 'string' ? state.distillRoute : ''
      const distillReady = state !== null && state.distillReady === true
      // 宿主半区还是旧版（没有 stats/evidence/pending 这些字段）：别显示错的数字，
      // 也别给一个按不动的提炼按钮，直接说清"重启一次就有了"。
      const hostReady = state !== null && state.stats !== null && typeof state.stats === 'object'
      const items = distill !== null && distill !== undefined && Array.isArray(distill.items) ? distill.items : []
      const candidates = state !== null && Array.isArray(state.candidates) ? state.candidates : []
      const marks = state !== null && state.marks !== null && typeof state.marks === 'object' ? state.marks : {}

      // 统计：新版宿主直接给；旧版宿主就用本地 marks 现算，至少数字是对的
      const localStats = (() => {
        let good = 0
        let bad = 0
        const files = new Set()
        for (const [file, entry] of Object.entries(marks)) {
          if (entry === null || typeof entry !== 'object') continue
          let touched = false
          for (const value of Object.values(entry)) {
            if (value === 'good') {
              good += 1
              touched = true
            } else if (value === 'bad') {
              bad += 1
              touched = true
            }
          }
          if (touched) files.add(file)
        }
        return { total: good + bad, good, bad, files: files.size, pending: 0, lastDistill: '' }
      })()
      const stats = hostReady ? state.stats : localStats
      const pending = typeof stats.pending === 'number' ? stats.pending : 0

      // 台面上有没有"规律"：把自动块和标题、说明行剔掉之后还剩不剩正文。
      // 只要作者写过东西就一定渲染，绝不因为格式判断把人的内容藏起来。
      const begin = profile.indexOf(AUTO_BEGIN)
      const end = profile.indexOf(AUTO_END)
      const rulesArea = begin !== -1 && end > begin ? profile.slice(0, begin) + profile.slice(end + AUTO_END.length) : profile
      const hasRules = rulesArea
        .split('\n')
        .map((line) => line.trim())
        .some((line) => line !== '' && !line.startsWith('#') && !line.startsWith('>'))

      // 标注来源：每篇各有多少好/坏，能点回「抽卡」定位到那一篇
      const sources = []
      for (const file of Object.keys(marks)) {
        const entry = marks[file] !== null && typeof marks[file] === 'object' ? marks[file] : {}
        let good = 0
        let bad = 0
        for (const value of Object.values(entry)) {
          if (value === 'good') good += 1
          else if (value === 'bad') bad += 1
        }
        if (good + bad === 0) continue
        sources.push({ file, good, bad })
      }
      sources.sort((a, b) => b.good + b.bad - (a.good + a.bad))

      const chip = (key, text, tone) =>
        React.createElement(
          'span',
          {
            key,
            style: {
              fontSize: 11.5,
              padding: '2px 8px',
              borderRadius: 99,
              border: '1px solid ' + (tone === undefined ? C.border : tone),
              color: tone === undefined ? C.sub : tone,
              whiteSpace: 'nowrap',
            },
          },
          text,
        )

      // 提炼是一次模型调用，通常十几秒：把已用时间显示出来，作者才知道没卡死
      useEffect(() => {
        if (distilling !== true) {
          setElapsed(0)
          return undefined
        }
        const started = Date.now()
        const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000)
        return () => clearInterval(timer)
      }, [distilling])

      const startEdit = () => {
        setDraft(profile)
        setEditing(true)
      }
      const save = async () => {
        setSaving(true)
        const done = await onSave(draft)
        setSaving(false)
        if (done) setEditing(false)
      }
      /** 删掉一条规律：只动那一行，其余原样。作者对规律有最终否决权。 */
      const removeRule = async (ruleText) => {
        const lines = profile.split('\n')
        const at = lines.findIndex((line) => line.trim() === '- ' + ruleText || line.trim() === ruleText)
        if (at === -1) return
        const next = lines.slice(0, at).concat(lines.slice(at + 1)).join('\n')
        await onSave(next)
      }
      const copyPath = async () => {
        try {
          await navigator.clipboard.writeText(profilePath)
          setCopied(true)
        } catch {
          setCopied(false) // 拿不到剪贴板也不影响：路径本身可选中复制
        }
      }
      const toggleEvidence = async () => {
        const next = !showEvidence
        setShowEvidence(next)
        if (next && evidenceText === '') {
          setEvidenceBusy(true)
          const text = await onEvidenceDoc()
          setEvidenceBusy(false)
          setEvidenceText(typeof text === 'string' ? text : '')
        }
      }
      const adopt = async () => {
        if (items.length === 0) return
        const chosen = items.filter((item, i) => skipped[i] !== true)
        if (chosen.length === 0) return
        await onAdopt(chosen, distill !== null && typeof distill.model === 'string' ? distill.model : '')
        setSkipped({})
      }

      // 还没选目录：这里没什么可看的
      if (dir === '') {
        return React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, paddingTop: 64 } },
          React.createElement('div', { style: { color: C.sub, fontSize: 13 } }, t('pickDirFirst')),
          React.createElement(
            'button',
            { onClick: onPickDir, style: btn({ fontSize: 13, padding: '8px 16px' }) },
            '📁 ' + t('pickDir'),
          ),
        )
      }

      const hostBanner = hostReady
        ? null
        : React.createElement(
            'div',
            {
              style: {
                flexShrink: 0,
                fontSize: 11.5,
                lineHeight: 1.7,
                color: C.danger,
                border: '1px solid ' + C.danger,
                borderRadius: 8,
                padding: '6px 10px',
                marginBottom: 8,
              },
            },
            t('hostOldBanner'),
          )

      const head = React.createElement(
        'div',
        { style: { padding: '2px 0 8px', flexShrink: 0 } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement('div', { style: { fontSize: 15, fontWeight: 700 } }, '📋 ' + t('profileTitle')),
          chip('c-marked', stats.total + ' ' + t('markedChip')),
          chip('c-good', '👍 ' + stats.good, C.ok),
          chip('c-bad', '👎 ' + stats.bad, C.danger),
          chip('c-pending', pending + ' ' + t('pendingChip'), pending > 0 ? C.accent : undefined),
          React.createElement('div', { style: { flex: 1 } }),
          editing
            ? React.createElement(
                React.Fragment,
                null,
                React.createElement('button', { onClick: () => setEditing(false), disabled: saving, style: btn({ fontSize: 12 }) }, t('cancel')),
                React.createElement(
                  'button',
                  {
                    onClick: () => void save(),
                    disabled: saving,
                    style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontWeight: 600, fontSize: 12 }),
                  },
                  saving ? t('saving') : t('save'),
                ),
              )
            : React.createElement(
                React.Fragment,
                null,
                React.createElement('button', { onClick: () => void copyPath(), style: btn({ fontSize: 12 }) }, copied ? '✓ ' + t('copied') : t('copyPath')),
                React.createElement('button', { onClick: startEdit, style: btn({ fontSize: 12 }) }, t('edit')),
              ),
        ),
        React.createElement(
          'div',
          {
            style: {
              marginTop: 6,
              fontSize: 11,
              color: C.sub,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              wordBreak: 'break-all',
              userSelect: 'text',
            },
          },
          '📄 ' + profilePath + (updatedAt === '' ? '' : '  ·  ' + t('updatedAt') + ' ' + updatedAt.slice(0, 19).replace('T', ' ')),
        ),
        React.createElement(
          'div',
          { style: { marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          React.createElement('span', { style: { fontSize: 11, color: C.sub } }, t('fromFiles')),
          ...sources.map((row) =>
            React.createElement(
              'button',
              {
                key: 'src-' + row.file,
                onClick: () => onJump(row.file),
                title: t('jumpToSource'),
                style: btn({ fontSize: 11, padding: '1px 8px' }),
              },
              baseNameOf(row.file) + ' 👍' + row.good + ' 👎' + row.bad,
            ),
          ),
        ),
      )

      /** 提炼条：一个按钮 + 会用到哪条模型路由 + 证据摘录入口。 */
      const distillBar = React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '8px 10px',
            margin: '6px 0',
            borderRadius: 10,
            border: '1px solid ' + C.border,
            background: 'rgba(127,127,127,0.05)',
            flexShrink: 0,
          },
        },
        React.createElement(
          'button',
          {
            onClick: onDistill,
            disabled: busy || distilling || pending === 0,
            style: btn({
              background: pending === 0 ? 'transparent' : C.accent,
              borderColor: pending === 0 ? C.border : C.accent,
              color: pending === 0 ? C.sub : '#fff',
              fontWeight: 600,
              fontSize: 12.5,
              padding: '6px 12px',
              opacity: busy || distilling ? 0.6 : 1,
            }),
          },
          distilling
            ? '⚗️ ' + t('distilling') + (elapsed > 0 ? ' ' + elapsed + 's' : '')
            : '⚗️ ' + t('distill') + (pending > 0 ? '（' + pending + '）' : ''),
        ),
        pending === 0 && items.length === 0
          ? React.createElement('span', { style: { fontSize: 11.5, color: C.sub } }, t('noPending'))
          : null,
        distillRoute === '' || !distillReady
          ? React.createElement('span', { style: { fontSize: 11.5, color: C.danger } }, t('distillNoRoute'))
          : React.createElement('span', { style: { fontSize: 11.5, color: C.sub } }, t('distillWith') + ' ' + distillRoute),
        React.createElement('div', { style: { flex: 1 } }),
        React.createElement(
          'button',
          { onClick: () => void onEvidence(), disabled: busy, style: btn({ fontSize: 11.5, padding: '3px 9px' }) },
          t('evidenceRefresh'),
        ),
      )

      /** 提炼结果审阅：勾上的才会进档案。 */
      const review =
        items.length === 0
          ? null
          : React.createElement(
              'div',
              {
                style: {
                  flexShrink: 0,
                  border: '1px solid ' + C.accent,
                  borderRadius: 10,
                  padding: '10px 12px',
                  margin: '2px 0 10px',
                  background: 'rgba(10,132,255,0.05)',
                },
              },
              React.createElement(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
                React.createElement('div', { style: { fontSize: 12.5, fontWeight: 700 } }, t('distillReview')),
                React.createElement('div', { style: { flex: 1 } }),
                typeof distill.model === 'string' && distill.model !== ''
                  ? React.createElement('span', { style: { fontSize: 11, color: C.sub } }, distill.model)
                  : null,
              ),
              distill.capped === true
                ? React.createElement(
                    'div',
                    { style: { fontSize: 11, color: C.sub, marginBottom: 6 } },
                    t('cappedHint') + ' ' + String(distill.used) + ' / ' + String(distill.pending) + ' ' + t('evidenceUnit'),
                  )
                : null,
              distill.finish === 'max-tokens'
                ? React.createElement('div', { style: { fontSize: 11, color: C.danger, marginBottom: 6 } }, t('truncatedHint'))
                : null,
              React.createElement(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflow: 'auto' } },
                ...items.map((item, i) =>
                  React.createElement(
                    'label',
                    {
                      key: 'cand-' + i,
                      style: {
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        fontSize: 13,
                        lineHeight: 1.7,
                        cursor: 'pointer',
                        opacity: skipped[i] === true ? 0.45 : 1,
                      },
                    },
                    React.createElement('input', {
                      type: 'checkbox',
                      checked: skipped[i] !== true,
                      onChange: () => setSkipped((prev) => ({ ...prev, [i]: !(prev[i] === true) })),
                      style: { marginTop: 4, flexShrink: 0 },
                    }),
                    React.createElement(
                      'span',
                      { style: { color: item.kind === 'bad' ? C.danger : C.ok, fontWeight: 700, flexShrink: 0 } },
                      item.kind === 'bad' ? '−' : '+',
                    ),
                    React.createElement('span', { style: { flex: 1, minWidth: 0 } }, item.text),
                  ),
                ),
              ),
              React.createElement(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 } },
                React.createElement(
                  'button',
                  {
                    onClick: () => void adopt(),
                    disabled: busy,
                    style: btn({ background: C.accent, borderColor: C.accent, color: '#fff', fontWeight: 600, fontSize: 12 }),
                  },
                  t('adoptSelected'),
                ),
                React.createElement(
                  'button',
                  { onClick: () => setSkipped({}), style: btn({ fontSize: 11.5 }) },
                  t('selectAll'),
                ),
                React.createElement(
                  'button',
                  {
                    onClick: () => {
                      const next = {}
                      items.forEach((item, i) => {
                        next[i] = true
                      })
                      setSkipped(next)
                    },
                    style: btn({ fontSize: 11.5 }),
                  },
                  t('selectNone'),
                ),
                React.createElement('div', { style: { flex: 1 } }),
                React.createElement('button', { onClick: () => onDistill('discard'), style: btn({ fontSize: 11.5 }) }, t('discardCandidates')),
              ),
            )

      /** 原文证据：默认折叠，展开才读。 */
      const evidenceBlock = React.createElement(
        'div',
        { style: { flexShrink: 0, marginTop: 10, borderTop: '1px solid ' + C.border, paddingTop: 8 } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          React.createElement(
            'button',
            { onClick: () => void toggleEvidence(), style: btn({ fontSize: 11.5, padding: '3px 9px' }) },
            '📄 ' + t('evidenceSection') + '（' + evidenceCount + ' ' + t('evidenceUnit') + ' · ' + formatBytes(evidenceBytes) + '）',
          ),
          React.createElement('span', { style: { fontSize: 11, color: C.danger } }, t('evidenceWarn')),
          React.createElement('div', { style: { flex: 1 } }),
          React.createElement(
            'span',
            { style: { fontSize: 10.5, color: C.sub, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' } },
            evidencePath,
          ),
        ),
        showEvidence
          ? React.createElement(
              'div',
              {
                style: {
                  marginTop: 8,
                  maxHeight: 300,
                  overflow: 'auto',
                  border: '1px solid ' + C.border,
                  borderRadius: 10,
                  padding: '8px 12px',
                  background: C.card,
                },
              },
              evidenceBusy
                ? React.createElement('div', { style: { fontSize: 12, color: C.sub } }, t('loading'))
                : evidenceText === ''
                  ? React.createElement('div', { style: { fontSize: 12, color: C.sub } }, t('emptyDoc'))
                  : React.createElement(React.Fragment, null, ...renderProfileDoc(evidenceText, t)),
            )
          : null,
      )

      const bodyStyle = { flex: 1, minHeight: 0, overflow: 'auto', padding: '2px 2px 12px' }

      if (editing) {
        return React.createElement(
          'div',
          { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } },
          head,
          React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginBottom: 6 } }, t('editHint')),
          React.createElement('textarea', {
            value: draft,
            onChange: (e) => setDraft(e.target.value),
            spellCheck: false,
            style: {
              flex: 1,
              minHeight: 240,
              width: '100%',
              boxSizing: 'border-box',
              resize: 'vertical',
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid ' + C.border,
              background: C.card,
              color: 'inherit',
              fontSize: 12.5,
              lineHeight: 1.7,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            },
          }),
        )
      }

      return React.createElement(
        'div',
        { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } },
        head,
        hostBanner,
        hostReady ? distillBar : null,
        hostReady ? review : null,
        React.createElement(
          'div',
          { style: bodyStyle },
          !hasRules
            ? React.createElement(
                'div',
                { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, paddingTop: 32 } },
                React.createElement('div', { style: { color: C.sub, fontSize: 14 } }, t('rulesEmpty')),
                React.createElement(
                  'div',
                  { style: { color: C.sub, fontSize: 12, textAlign: 'center', maxWidth: 460, lineHeight: 1.8 } },
                  stats.total === 0 ? t('noMarksYet') : t('rulesOnlyHint'),
                ),
              )
            : React.createElement(
                React.Fragment,
                null,
                React.createElement('div', { style: { fontSize: 11.5, color: C.sub, marginBottom: 6 } }, t('rulesOnlyHint')),
                ...renderProfileDoc(profile, t, {
                  onRemoveRule: (rule) => void removeRule(rule),
                  evidence: prov,
                  expandedRule: provRule,
                  onEvidenceRule: (rule) => setProvRule(rule),
                }),
              ),
        ),
        hostReady ? evidenceBlock : null,
      )
    }

    exports.name = 'dsh-novel-craft'
    exports.inject = ['slots', 'locale']
    // 纯逻辑出口：浏览器端模块没法直接单测，这几个函数靠它跑断言
    exports.__internals = {
      UpdateResult,
      shortPath,
      baseNameOf,
      dirsFromDiscover,
      readRecents,
      rememberDir,
      renderProfileDoc,
      candidateLabel,
      candidateLabels,
      charCount,
      formatChars,
      keyToAction,
      isTypingTarget,
      CANDIDATE_HINT,
      RECENT_KEY,
      // 0.2 的面板：单测直接按 props 渲染它们，比排队强制 useState 稳得多
      tf,
      noteTone,
      statusText,
      Chip,
      TensionChart,
      ChapterBoard,
      ChapterDetail,
      PackPanel,
      NotePanel,
      RevisionPanel,
      PlotView,
      StageView,
      NewChapterWizard,
      DRAFT_LETTER,
    }

    exports.apply = function (ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-novel-craft: i18n')
      ctx.slots.inject('sidebar.footer.action', () =>
        ctx.slots.register(
          { name: 'sidebar.footer.action', id: 'novel-craft', order: 9, label: () => ctx.locale.bind(NS)('entry') },
          (props) =>
            React.createElement(CraftEntry, {
              ...props,
              t: ctx.locale.bind(NS),
            }),
        ),
      )
      let scope
      ctx.slots.inject('shell.overlay', () =>
        ctx.slots.register(
          { name: 'shell.overlay', id: 'nv-craft', order: 25 },
          (props) =>
            React.createElement(CraftWorkbench, {
              ...props,
              t: ctx.locale.bind(NS),
              scope: (scope ??= settingsScopeOf(ctx)),
              getWs: () => {
                const workspaces = ctx.get('workspaces')
                const picker = ctx.get('uiWorkspace') ?? workspaces
                return {
                  list: workspaces?.list,
                  listDirectory: picker?.listDirectory?.bind(picker),
                  pickDirectory: picker?.pickDirectory?.bind(picker),
                }
              },
            }),
        ),
      )
    }

    return module.exports
  },
})
