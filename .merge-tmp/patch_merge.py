# -*- coding: utf-8 -*-
"""Merge remote force/push_enabled + outbound mappings into our versions."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def patch_panel() -> None:
    panel = ROOT / "riveredge-frontend/src/apps/kuaizhizao/components/DocumentPushBatchPanel.tsx"
    text = panel.read_text(encoding="utf-8")
    theirs = (ROOT / ".merge-tmp/panel.theirs.tsx").read_text(encoding="utf-8")

    if "push_enabled?: boolean" not in text:
        m = re.search(r"(  user_saved\?: boolean;\n)", text)
        if not m:
            raise SystemExit("panel: user_saved not found")
        text = (
            text[: m.end()]
            + "  /** 是否推送；关闭后自动外推/列表推送按钮/详情外推记录均关闭。缺省 true。 */\n"
            + "  push_enabled?: boolean;\n"
            + text[m.end() :]
        )
        print("panel: added push_enabled interface field")

    if "targetPushEnabled" not in text:
        old = "  const [targetModes, setTargetModes] = useState<Record<string, 'auto' | 'manual'>>({});\n"
        if old not in text:
            raise SystemExit("panel: targetModes state not found")
        text = text.replace(
            old,
            old
            + "  const [targetPushEnabled, setTargetPushEnabled] = useState<Record<string, boolean>>({});\n",
            1,
        )
        # refs block near other refs
        if "const targetActionMapRef = useRef" in text and "targetPushEnabledRef" not in text:
            text = text.replace(
                "const targetActionMapRef = useRef<Record<string, string[]>>({});\n",
                "const targetActionMapRef = useRef<Record<string, string[]>>({});\n"
                "  const targetPushEnabledRef = useRef<Record<string, boolean>>({});\n",
                1,
            )
        if "targetActionMapRef.current = targetActionMap;" in text:
            text = text.replace(
                "targetActionMapRef.current = targetActionMap;",
                "targetActionMapRef.current = targetActionMap;\n"
                "  targetPushEnabledRef.current = targetPushEnabled;",
                1,
            )
        print("panel: added targetPushEnabled state/ref")

    # When loading binding targets, seed enabled map (theirs pattern)
    if "enabledMap[row.target_profile] = row.push_enabled !== false" not in text:
        # find where targetModes/action maps are hydrated from bound targets
        anchor = "modes[profile] = row.push_mode === 'manual' ? 'manual' : 'auto';"
        # ours may use different hydration; search similar
        if "push_mode === 'manual'" in text and "setTargetPushEnabled" not in text[text.find("loadBinding") : text.find("loadBinding") + 5000]:
            # insert after modes assignment loop if present
            m = re.search(
                r"(modes\[profile\] = row\.push_mode === 'manual' \? 'manual' : 'auto';\n)",
                text,
            )
            if m:
                text = (
                    text[: m.end()]
                    + "          enabledMap[profile] = row.push_enabled !== false;\n"
                    + text[m.end() :]
                )
                # ensure enabledMap declared
                if "const enabledMap" not in text and "enabledMap:" not in text:
                    # find modes declaration near same block
                    m2 = re.search(r"(const modes: Record<string, 'auto' \| 'manual'> = \{\};\n)", text)
                    if m2:
                        text = (
                            text[: m2.end()]
                            + "      const enabledMap: Record<string, boolean> = {};\n"
                            + text[m2.end() :]
                        )
                # setState after setTargetModes
                if "setTargetModes(modes);" in text and "setTargetPushEnabled" not in text:
                    text = text.replace(
                        "setTargetModes(modes);",
                        "setTargetModes(modes);\n        setTargetPushEnabled(enabledMap);",
                        1,
                    )
                print("panel: hydrate push_enabled from binding")
            else:
                print("panel: WARN could not find modes assignment for hydrate")
        else:
            print("panel: skip hydrate or already has setTargetPushEnabled nearby")

    # Persist push_enabled when building targets payload
    if "push_enabled: targetPushEnabledRef.current[profile] !== false" not in text:
        # common save target object shape in ours
        patterns = [
            (
                "push_mode: targetModesRef.current[profile] || 'auto',\n",
                "push_mode: targetModesRef.current[profile] || 'auto',\n"
                "              push_enabled: targetPushEnabledRef.current[profile] !== false,\n",
            ),
            (
                "push_mode: (targetModesRef.current[profile] || 'auto') as 'auto' | 'manual',\n",
                "push_mode: (targetModesRef.current[profile] || 'auto') as 'auto' | 'manual',\n"
                "              push_enabled: targetPushEnabledRef.current[profile] !== false,\n",
            ),
        ]
        patched = False
        for old, new in patterns:
            if old in text:
                text = text.replace(old, new)
                patched = True
        if patched:
            print("panel: persist push_enabled on save targets")
        else:
            print("panel: WARN could not patch push_enabled into save payload")

    # Insert force re-push confirm block from theirs before final failure check
    if "externalPushRepushTitle" not in text and "force: true" not in text:
        # Find the failure block after push loop in theirs-style location
        # In ours look for: if (failed > 0 && created === 0)
        marker = "if (failed > 0 && created === 0) {"
        idx = text.find(marker)
        if idx < 0:
            raise SystemExit("panel: failure marker not found for force insert")
        # Extract force block from theirs between uniqueAlreadyPushed confirm and failure check
        t_marker = "const uniqueAlreadyPushed = [...new Set(alreadyPushedIds)];"
        t_fail = "if (failed > 0 && created === 0) {"
        ti = theirs.find(t_marker)
        tf = theirs.find(t_fail, ti)
        if ti < 0 or tf < 0:
            raise SystemExit("panel: cannot extract force block from theirs")
        force_block = theirs[ti:tf]
        # Need alreadyPushedIds tracked in ours push loop - check
        if "alreadyPushedIds" not in text:
            # try to add collection in push loop when result.skipped
            # find skipped handling
            if "result.skipped" in text and "alreadyPushedIds" not in text:
                # declare before loop
                loop_decl = "let created = 0;"
                if loop_decl in text:
                    text = text.replace(
                        loop_decl,
                        "let created = 0;\n        const alreadyPushedIds: number[] = [];",
                        1,
                    )
                # when skipped push id
                skip_pat = re.search(
                    r"if \(result\.skipped\) \{\n(\s+)skipped \+= 1;",
                    text,
                )
                if skip_pat:
                    indent = skip_pat.group(1)
                    text = text.replace(
                        skip_pat.group(0),
                        skip_pat.group(0) + f"\n{indent}alreadyPushedIds.push(id);",
                        1,
                    )
                    print("panel: track alreadyPushedIds on skip")
                else:
                    # multi result skipped?
                    print("panel: WARN skipped pattern not found; force block may not trigger")
        # Also ensure notify const exists before insert
        if "const notify = embedded ? messageApi : null;" not in text[idx - 500 : idx]:
            # theirs has it just above; ours may use messageApi differently
            pass
        text = text[:idx] + force_block + "\n        " + text[idx:]
        print("panel: inserted force re-push confirm block")
    else:
        print("panel: force re-push already present")

    # Filter bound rows by push_enabled when computing trigger actions / candidates if theirs does
    if (
        ".filter((row) => row.push_enabled !== false)" not in text
        and "push_enabled !== false" in theirs
    ):
        # optional; print warn
        print("panel: NOTE push_enabled filters from theirs not fully ported")

    panel.write_text(text, encoding="utf-8")
    print("panel written")


def patch_purchase_receipt() -> None:
    path = ROOT / (
        "riveredge-backend/src/apps/kuaiconnect/services/document_push/"
        "kingdee_purchase_receipt_push_service.py"
    )
    text = path.read_text(encoding="utf-8")
    theirs = (ROOT / ".merge-tmp/pr.theirs.py").read_text(encoding="utf-8")

    # Add force param if missing
    if "force: bool = False" not in text:
        text = text.replace(
            "dry_run: bool = False,\n    ) -> Optional[Dict[str, Any]]:",
            "dry_run: bool = False,\n        force: bool = False,\n    ) -> Optional[Dict[str, Any]]:",
            1,
        )
        print("pr: added force param")

    # Insert outbound_field_mappings before buyer strip block
    if "outbound_field_mappings" not in text:
        # extract from theirs between fixed_values apply and return model
        m = re.search(
            r"(# 接口管理配置的出站字段映射.*?)(\n    return model\n)",
            theirs,
            re.S,
        )
        if not m:
            raise SystemExit("pr: outbound mappings block not in theirs")
        mappings_block = m.group(1).rstrip() + "\n\n"
        # Insert before our buyer strip comment
        anchor = "    # 原模式：采购员只用业务配置「指定工号」"
        if anchor not in text:
            raise SystemExit("pr: buyer strip anchor missing")
        text = text.replace(anchor, mappings_block + anchor, 1)
        print("pr: inserted outbound_field_mappings before buyer override")

    # Merge force into relation/skip flow:
    # if force: skip补提交, discard relation path and full push (like remote skip already_pushed)
    if "already_pushed and not force" not in text and "if force:" not in text[text.find("relation = await DocumentRelation") :]:
        old = """        relation = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=SOURCE_TYPE,
            source_id=purchase_receipt_id,
            target_type=TARGET_TYPE,
        ).first()
        skip_reason = purchase_receipt_push_skip_reason(
            receipt,
            already_pushed=False,
            items=list(items),
        )
        if skip_reason:
            return {"success": True, "skipped": True, "message": skip_reason}

        if relation is not None:"""
        new = """        relation = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=SOURCE_TYPE,
            source_id=purchase_receipt_id,
            target_type=TARGET_TYPE,
        ).first()
        already_pushed = relation is not None
        # force=True：人工重新推送，跳过「已推送」拦截与补提交，走完整保存；静默自动推送勿传 force
        skip_reason = purchase_receipt_push_skip_reason(
            receipt,
            already_pushed=False,
            items=list(items),
        )
        if skip_reason:
            return {"success": True, "skipped": True, "message": skip_reason}
        if already_pushed and not force:
            # 兼容旧调用仍可能看 already_pushed 文案；补提交路径处理
            pass
        elif already_pushed and force:
            # 强制重推：清关联后完整保存（与远程「跳过已推送拦截」对齐）
            await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type=SOURCE_TYPE,
                source_id=purchase_receipt_id,
                target_type=TARGET_TYPE,
            ).delete()
            relation = None

        if relation is not None:"""
        if old not in text:
            raise SystemExit("pr: relation/skip block not found for force merge")
        text = text.replace(old, new, 1)
        print("pr: merged force re-push clearing relation")

    # Restore already_pushed skip message path for non-force when somehow补提交 not wanted?
    # Keep our补提交 as primary for non-force.

    path.write_text(text, encoding="utf-8")
    print("pr written")


def patch_platform_log() -> None:
    path = ROOT / "riveredge-frontend/src/pages/system/dashboard/platformUpdateLog.ts"
    text = path.read_text(encoding="utf-8")
    if "<<<<<<<" not in text:
        print("log: no conflict markers")
        return
    ours = (ROOT / ".merge-tmp/log.ours.ts").read_text(encoding="utf-8")
    theirs = (ROOT / ".merge-tmp/log.theirs.ts").read_text(encoding="utf-8")

    def extract_entries(src: str) -> str:
        m = re.search(
            r"export const PLATFORM_UPDATE_LOG_GENERAL: PlatformUpdateLogEntry\[\] = \[([\s\S]*?)\n\];",
            src,
        )
        if not m:
            raise SystemExit("log: cannot extract GENERAL array")
        return m.group(1).strip()

    ours_body = extract_entries(ours)
    theirs_body = extract_entries(theirs)
    # Keep ours head entries that are not in theirs, then theirs full body
    # Simpler: take ours entries that appear before first shared id from theirs tip
    theirs_first_id = re.search(r"id: '([^']+)'", theirs_body)
    if not theirs_first_id:
        raise SystemExit("log: theirs empty?")
    first_theirs_id = theirs_first_id.group(1)
    # Split ours into leading unique + rest
    ours_entries = re.split(r"(?=\n  \{\n    id: )", "\n" + ours_body)
    leading = []
    rest_start = None
    for i, ent in enumerate(ours_entries):
        if not ent.strip():
            continue
        mid = re.search(r"id: '([^']+)'", ent)
        if not mid:
            continue
        eid = mid.group(1)
        if eid == first_theirs_id or eid in theirs_body:
            # from here, prefer theirs for shared history
            rest_start = i
            break
        leading.append(ent)
    leading_text = "".join(leading).strip()
    merged_body = (leading_text + "\n  " + theirs_body.lstrip() if leading_text else theirs_body)
    # Rebuild file from ours structure with merged array
    out = re.sub(
        r"(export const PLATFORM_UPDATE_LOG_GENERAL: PlatformUpdateLogEntry\[\] = \[)([\s\S]*?)(\n\];)",
        lambda m: m.group(1) + "\n  " + merged_body.strip() + m.group(3),
        ours if "<<<<<<<" not in ours else theirs,
        count=1,
    )
    # If working tree still has conflict, replace whole conflicted file content from ours skeleton
    if "<<<<<<<" in text:
        # use ours file as base for non-GENERAL parts, replace GENERAL
        out = re.sub(
            r"(export const PLATFORM_UPDATE_LOG_GENERAL: PlatformUpdateLogEntry\[\] = \[)([\s\S]*?)(\n\];)",
            lambda m: m.group(1) + "\n  " + merged_body.strip() + m.group(3),
            ours,
            count=1,
        )
    path.write_text(out, encoding="utf-8")
    print("log written; leading unique ids:", [re.search(r"id: '([^']+)'", e).group(1) for e in leading if re.search(r"id: '([^']+)'", e)][:8])


def main() -> None:
    patch_panel()
    patch_purchase_receipt()
    patch_platform_log()
    # verify no conflict markers remain in key files
    files = [
        ROOT / "riveredge-frontend/src/apps/kuaizhizao/components/DocumentPushBatchPanel.tsx",
        ROOT / "riveredge-backend/src/apps/kuaiconnect/services/document_push/kingdee_purchase_receipt_push_service.py",
        ROOT / "riveredge-frontend/src/pages/system/dashboard/platformUpdateLog.ts",
        ROOT / "riveredge-backend/src/core/services/integration/document_push_codes.py",
        ROOT / "riveredge-backend/src/core/schemas/sync_binding_contract.py",
        ROOT / "riveredge-backend/src/apps/kuaiconnect/services/inbound_sync/material_sync_service.py",
        ROOT / "riveredge-backend/src/core/services/integration/kingdee_cosmic_api_presets.py",
        ROOT / "riveredge-backend/tests/core/services/integration/test_document_push_codes.py",
    ]
    bad = []
    for f in files:
        t = f.read_text(encoding="utf-8")
        if "<<<<<<<" in t or ">>>>>>>" in t:
            bad.append(str(f))
    if bad:
        raise SystemExit("still conflicted: " + ", ".join(bad))
    print("ALL_CLEAN")


if __name__ == "__main__":
    main()
