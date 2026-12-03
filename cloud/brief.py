from review_metrics import closed_count, pending_case, stage_label
"""Compact Feishu notification card. No chat receiver is implied by a webhook."""
import json
import re
from pathlib import Path

FEISHU_OVERVIEW = "https://fjdynamics.feishu.cn/base/X9rmbnf25aBv7isYJvYcA9UfnIe?table=tblUcSezDdVSfWsa"
ARCHIVE_MAP = Path(__file__).resolve().parent.parent / "assets/feishu-daily-archives.json"

def archived_report_url(day, map_path=None):
    """Public projection only; absent, ambiguous or invalid records stay pending."""
    try:
        rows = json.loads(Path(map_path or ARCHIVE_MAP).read_text(encoding="utf-8"))
        if not isinstance(rows, list):
            return None
        matches = [r for r in rows if isinstance(r, dict) and r.get("report_day") == day]
        if len(matches) != 1 or matches[0].get("archive_status") != "archived":
            return None
        url = matches[0].get("document_url", "")
        return url if isinstance(url, str) and re.fullmatch(r"https://fjdynamics\.feishu\.cn/docx/[A-Za-z0-9]+", url) else None
    except (OSError, ValueError):
        return None

def brief_card(state, day, latest, today, test=False, archive_map_path=None):
    c=latest or {};cv=c.get('coverage') or {};priority=c.get('priority') or {}
    pending=sum(state.get('receipts',{}).get(e['id'],{}).get('status')!='synced' for e in today)
    from report_state import report_overviews
    current=next((e for e in report_overviews(state) if e['day']==day),None)
    cutoff=(current or {}).get('at');pc=(current or {}).get('priorityCurrent')
    if cutoff:
        from report_sections_text import beijing
        cutoff=beijing(cutoff)
    scope=f"**{cv.get('searched',0)} / {cv.get('total',0)}** 个入口已有成功查询" if cv else '目标范围快照暂缺，覆盖率不作估算'
    pending_only=cv.get('pendingOnly') if isinstance(cv.get('pendingOnly'), int) and cv.get('pendingOnly') > 0 else 0
    failure_reasons=[str(r).strip() for r in (c.get('failureReasons') or []) if isinstance(r, str) and r.strip()][:3]
    base=FEISHU_OVERVIEW
    report=archived_report_url(day, map_path=archive_map_path)
    header=('【格式验证】' if test else '')+'丰疆品牌监控日报 · '+day
    fields=[('新增线索',c.get('new',0)),('内容变化',c.get('changed',0)),('待完成核查',c.get('pending',0)),('已结案' if c.get('statsVersion')==2 else '已完成处置',closed_count(c))]
    coverage_lines=scope+(f"\n待执行 {cv.get('unattempted',0)} · 待补查入口 {cv.get('failedOnly',0)}"+(f" · 仅待续查 {pending_only}" if pending_only else '') if cv else '')+f"\n未解决失败查询 {c.get('failed',0)} · 待归档更新 {pending}"+(f"\n失败摘要：{'；'.join(failure_reasons)}" if failure_reasons else '')
    body=[{'tag':'div','text':{'tag':'lark_md','content':('联调测试：用于核实卡片投递，不替代当日正式简报。\n' if test else '')+('**监控摘要**\n公开线索按页面去重，全部交由人工核查。' if latest else '**数据状态**\n尚无可用累计，不代表没有风险。')}},
          {'tag':'div','fields':[{'is_short':True,'text':{'tag':'lark_md','content':'**'+title+'**\n'+str(value)}} for title,value in fields]},
          {'tag':'hr'},
          {'tag':'div','text':{'tag':'lark_md','content':'**检索覆盖**\n'+coverage_lines}},
          {'tag':'div','text':{'tag':'lark_md','content':'**处置建议**\n'+'先核对商家身份、品牌使用及授权依据，再按处理结论归类。'+'未完成站点将在后续检索周期继续轮转。'}},
          ({'tag':'action','actions':[{'tag':'button','text':{'tag':'plain_text','content':'查阅当日日报'},'url':report,'type':'primary'}]} if report else {'tag':'div','text':{'tag':'plain_text','content':'当日日报：待归档（'+day+'）；可通过日报总览查看归档进度。'}}),
          {'tag':'action','actions':[
              {'tag':'button','text':{'tag':'plain_text','content':'历史监控线索表'},'url':'https://fjdynamics.feishu.cn/base/X9rmbnf25aBv7isYJvYcA9UfnIe?table=tbl76uhMEgt3fmQK','type':'default'},
              {'tag':'button','text':{'tag':'plain_text','content':'日报总览'},'url':base,'type':'default'}]},
          {'tag':'note','elements':[{'tag':'plain_text','content':'数据截至 '+(cutoff or '尚无记录')+('\n北京时间前日18:00至当日09:20检索，09:30左右发布；云端队列可能延迟。\n每日仅发送一次；正式快照固定，后续处理在实时台账查看。' if state.get('reportPolicy') else '\n北京时间 00:00 起分批检索，10:30 定时汇总已保存数据；云端队列可能延迟。\n每日仅发送一次；后续查询与复核更新同一日报，数字可能增加。')+'\n通知机器人：不支持群内问答。'}]}]
    if pc:
        q=pc['counts'];body.insert(2,{'tag':'div','text':{'tag':'lark_md','content':f"**当前复核优先级**\n高 {q.get('high',0)} · 中 {q.get('medium',0)} · 低 {q.get('low',0)}{('（原报告另有 '+str(q['pending'])+' 条旧版未分类结果，原始记录保留）') if q.get('pending') else ''}\n仅安排复核顺序，不代表侵权判断。"}})
    return {'msg_type':'interactive','card':{'config':{'wide_screen_mode':True},'header':{'template':'turquoise','title':{'tag':'plain_text','content':header}},'elements':body}}
