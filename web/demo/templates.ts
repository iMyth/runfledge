import type { Spec } from "../../shared/spec.ts";
import notes from "../../examples/changelog.json" with { type: "json" };
import links from "../../examples/extract-links.json" with { type: "json" };
import triage from "../../examples/triage.json" with { type: "json" };

export function templates(zh: boolean): Spec[] {
  const report = zh
    ? ["本周进展", "风险与阻塞", "下周计划"]
    : ["Progress", "Risks", "Next steps"];
  return [
    {
      ...triage,
      format: "runfledge/v1",
      mode: "local",
      name: zh ? "工单分诊" : triage.name,
      description: zh
        ? "根据故障影响和关键词给出优先级及处理建议。"
        : triage.description,
      source: zh
        ? triage.source
            .replace("Page the on-call engineer", "立即通知值班工程师")
            .replace("Request reproduction steps", "请补充复现步骤")
            .replace("Review in backlog", "加入待办列表")
            .replace("失败|报错", "失败|报错|崩溃|错误")
        : triage.source,
      tests: [
        {
          input: zh ? "支付页面加载失败" : "Checkout failed on mobile",
          contains: "P1",
        },
        {
          input: zh
            ? "全站故障，所有用户无法登录"
            : "Outage across all regions",
          contains: "P0",
        },
        { input: zh ? "希望增加深色模式" : "Add dark mode", contains: "P2" },
      ],
    },
    {
      ...links,
      format: "runfledge/v1",
      mode: "local",
      name: zh ? "链接提取器" : links.name,
      description: zh
        ? "从文本中提取网址，按出现顺序去重。"
        : links.description,
      tests: [...links.tests, { input: "", contains: "No links found" }],
    },
    {
      ...notes,
      format: "runfledge/v1",
      mode: "local",
      name: zh ? "更新日志" : notes.name,
      description: zh
        ? "将 Git 提交记录按新增、修复和其他变更分组。"
        : notes.description,
    },
    {
      ...notes,
      format: "runfledge/v1",
      mode: "local",
      name: zh ? "项目周报助手" : "Weekly report",
      description: zh
        ? "将逐行工作记录整理成进展、风险和下一步计划。"
        : "Group work notes by progress, risks and next steps.",
      instructions: zh
        ? "每行一条记录，按主题分组。"
        : "Group one note per line by topic.",
      source: `function transform(input: string): string {
  const headings = ${JSON.stringify(report)}
  const sections: string[][] = [[], [], []]
  for (const line of input.trim().split(/\\n/)) {
    const note = line.trim()
    if (!note) continue
    const group = /risk|block|delay|风险|阻塞|延期/i.test(note) ? 1
      : /next|plan|todo|计划|下周|待办/i.test(note) ? 2 : 0
    sections[group].push("- " + note)
  }
  return sections.map((items,i) => items.length
    ? "## " + headings[i] + "\\n" + items.join("\\n") : "")
    .filter(Boolean).join("\\n\\n") || "—"
}`,
      tests: [
        {
          input: zh
            ? "完成用户访谈\n风险：交付延期"
            : "Customer interviews done\nRisk of delay",
          contains: report[1]!,
        },
        {
          input: zh ? "下周发布第一版" : "Next week ship the first build",
          contains: report[2]!,
        },
      ],
    },
  ];
}

export function templateFor(goal: string, zh: boolean, current?: Spec): Spec {
  const all = templates(zh);
  const index = [
    /工单|分诊|故障|triage|ticket|priority|报错/i,
    /链接|网址|URL|links?/i,
    /提交|更新日志|changelog|release notes|commit/i,
    /周报|weekly|report|总结|汇报/i,
  ].findIndex((re) => re.test(goal));
  let spec = index >= 0 ? all[index]! : current;
  if (!spec) {
    const upper = /大写|upper\s?case/i.test(goal);
    const lower = /小写|lower\s?case/i.test(goal);
    const name =
      upper || lower
        ? zh
          ? "大小写转换"
          : "Case converter"
        : zh
          ? "文本整理助手"
          : "Text cleaner";
    const description =
      upper || lower
        ? zh
          ? "去掉首尾空格并转换大小写。"
          : "Trim and convert letter case."
        : zh
          ? "去除首尾空白并合并重复的空格。"
          : "Trim text and collapse repeated spaces.";
    spec = {
      ...all[0]!,
      name,
      description,
      instructions: description,
      source: `function transform(input: string): string {
  return input.trim()${upper ? ".toUpperCase()" : lower ? ".toLowerCase()" : '.replace(/\\s+/g, " ")'}
}`,
      tests: [
        {
          input: "  Try   Me  ",
          contains: upper ? "TRY   ME" : lower ? "try   me" : "Try Me",
        },
      ],
    };
  }
  const custom = goal
    .match(
      /(?:名叫|取名为?|命名为|叫做?|改名为?|named? |called )\s*["“「]?([^\n，。！,!"”」]{1,60})/i,
    )?.[1]
    ?.trim();
  return { ...spec, name: custom || (current?.name ?? spec.name) };
}
