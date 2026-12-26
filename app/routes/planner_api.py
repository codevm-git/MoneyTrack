"""
REST API Blueprint for the MoneyTrack Life Scenario Planner.
Thin HTTP controllers delegating strictly to ScenarioPlannerService.
All monetary values travel as integer paise (1 INR = 100 paise).
"""

from flask import Blueprint, jsonify, request

from app.routes.api import get_current_profile_id
from app.services.scenario_planner_service import ScenarioPlannerService


planner_api_bp = Blueprint("planner_api", __name__, url_prefix="/api/planner")
planner_service = ScenarioPlannerService()


@planner_api_bp.route("/profile", methods=["GET"])
def get_planner_profile():
    profile_id = get_current_profile_id()
    editing_raw = request.args.get("editing_plan_id")
    editing_id = int(editing_raw) if editing_raw and editing_raw.isdigit() else None
    try:
        return jsonify(planner_service.get_financial_profile(profile_id, editing_plan_id=editing_id))
    except Exception:
        return jsonify({"error": "Failed to aggregate financial profile."}), 500


@planner_api_bp.route("/settings", methods=["GET"])
def get_planner_settings():
    profile_id = get_current_profile_id()
    return jsonify(planner_service.get_settings(profile_id))


@planner_api_bp.route("/settings", methods=["PUT"])
def update_planner_settings():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        if data.get("clear_overrides"):
            updated = planner_service.clear_overrides(profile_id)
        else:
            updated = planner_service.update_settings(profile_id, data)
        return jsonify({"success": True, "settings": updated})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception:
        return jsonify({"error": "Failed to update planner settings."}), 500


@planner_api_bp.route("/accounts/<int:account_id>/emergency", methods=["PUT"])
def toggle_account_emergency(account_id: int):
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    is_protected = bool(data.get("is_protected_emergency", False))
    ok = planner_service.set_account_emergency_flag(profile_id, account_id, is_protected)
    if not ok:
        return jsonify({"error": "Account not found or is a dedicated savings goal wallet."}), 404
    return jsonify({"success": True, "account_id": account_id, "is_protected_emergency": is_protected})


# --- Templates ---
@planner_api_bp.route("/templates", methods=["GET"])
def list_templates():
    profile_id = get_current_profile_id()
    return jsonify({"templates": planner_service.list_templates(profile_id)})


@planner_api_bp.route("/templates", methods=["POST"])
def create_template():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        tpl = planner_service.create_custom_template(profile_id, data)
        return jsonify({"success": True, "template": tpl}), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception:
        return jsonify({"error": "Failed to create custom scenario."}), 500


# --- Drafts (Debounced Auto-Save) ---
@planner_api_bp.route("/drafts/<string:slug>", methods=["GET"])
def get_draft(slug: str):
    profile_id = get_current_profile_id()
    try:
        return jsonify(planner_service.get_draft(profile_id, slug))
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 404


@planner_api_bp.route("/drafts/<string:slug>", methods=["PUT"])
def save_draft(slug: str):
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        draft = planner_service.save_draft(profile_id, slug, data)
        return jsonify({"success": True, "draft": draft})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception:
        return jsonify({"error": "Failed to save draft."}), 500


@planner_api_bp.route("/drafts/<string:slug>", methods=["DELETE"])
def reset_draft(slug: str):
    profile_id = get_current_profile_id()
    try:
        draft = planner_service.reset_draft(profile_id, slug)
        return jsonify({"success": True, "draft": draft})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 404


# --- Evaluation ---
@planner_api_bp.route("/evaluate", methods=["POST"])
def evaluate_scenario():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        return jsonify(planner_service.evaluate(profile_id, data))
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception:
        return jsonify({"error": "Failed to evaluate scenario."}), 500


# --- Recurring Commitments ---
@planner_api_bp.route("/commitments", methods=["GET"])
def list_commitments():
    profile_id = get_current_profile_id()
    return jsonify({"commitments": planner_service.list_commitments(profile_id)})


@planner_api_bp.route("/commitments", methods=["POST"])
def create_commitment():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        item = planner_service.create_commitment(profile_id, data)
        return jsonify({"success": True, "commitment": item}), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/commitments/<int:commitment_id>", methods=["PUT"])
def update_commitment(commitment_id: int):
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        item = planner_service.update_commitment(profile_id, commitment_id, data)
        if not item:
            return jsonify({"error": "Commitment not found."}), 404
        return jsonify({"success": True, "commitment": item})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/commitments/<int:commitment_id>", methods=["DELETE"])
def delete_commitment(commitment_id: int):
    profile_id = get_current_profile_id()
    ok = planner_service.delete_commitment(profile_id, commitment_id)
    if not ok:
        return jsonify({"error": "Commitment not found."}), 404
    return jsonify({"success": True})


@planner_api_bp.route("/commitments/import-calendar", methods=["POST"])
def import_commitments_from_calendar():
    profile_id = get_current_profile_id()
    added = planner_service.import_commitments_from_calendar(profile_id)
    return jsonify({"success": True, "added_count": added})


# --- What-If Versions ---
@planner_api_bp.route("/what-if", methods=["GET"])
def list_what_if():
    profile_id = get_current_profile_id()
    slug = request.args.get("scenario_slug", "marriage")
    use_return = request.args.get("use_return_rate", "false").lower() in ("1", "true", "yes")
    seed_defaults = request.args.get("seed_defaults", "true").lower() not in ("0", "false", "no")
    versions = planner_service.list_what_if(
        profile_id, slug, use_return_rate=use_return, seed_defaults=seed_defaults
    )
    return jsonify({"versions": versions})


@planner_api_bp.route("/what-if", methods=["POST"])
def create_what_if():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        v = planner_service.create_what_if(profile_id, data)
        return jsonify({"success": True, "version": v}), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/what-if/<int:version_id>", methods=["PUT"])
def update_what_if(version_id: int):
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        v = planner_service.update_what_if(profile_id, version_id, data)
        if not v:
            return jsonify({"error": "What-If version not found."}), 404
        return jsonify({"success": True, "version": v})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/what-if/<int:version_id>", methods=["DELETE"])
def delete_what_if(version_id: int):
    profile_id = get_current_profile_id()
    ok = planner_service.delete_what_if(profile_id, version_id)
    if not ok:
        return jsonify({"error": "What-If version not found."}), 404
    return jsonify({"success": True})


# --- Saved Plans ---
@planner_api_bp.route("/saved-plans", methods=["GET"])
def list_saved_plans():
    profile_id = get_current_profile_id()
    return jsonify({"plans": planner_service.list_saved_plans(profile_id)})


@planner_api_bp.route("/saved-plans", methods=["POST"])
def save_plan():
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        plan = planner_service.save_plan(profile_id, data)
        return jsonify({"success": True, "plan": plan}), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/saved-plans/<int:plan_id>", methods=["PUT"])
def update_saved_plan(plan_id: int):
    profile_id = get_current_profile_id()
    data = request.get_json(silent=True) or {}
    try:
        plan = planner_service.update_saved_plan(profile_id, plan_id, data)
        if not plan:
            return jsonify({"error": "Saved plan not found."}), 404
        return jsonify({"success": True, "plan": plan})
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@planner_api_bp.route("/saved-plans/<int:plan_id>/duplicate", methods=["POST"])
def duplicate_saved_plan(plan_id: int):
    profile_id = get_current_profile_id()
    plan = planner_service.duplicate_saved_plan(profile_id, plan_id)
    if not plan:
        return jsonify({"error": "Saved plan not found."}), 404
    return jsonify({"success": True, "plan": plan}), 201


@planner_api_bp.route("/saved-plans/<int:plan_id>", methods=["DELETE"])
def delete_saved_plan(plan_id: int):
    profile_id = get_current_profile_id()
    ok = planner_service.delete_saved_plan(profile_id, plan_id)
    if not ok:
        return jsonify({"error": "Saved plan not found."}), 404
    return jsonify({"success": True})


# --- CSV Bank Statement Import ---
@planner_api_bp.route("/import/csv", methods=["POST"])
def import_csv():
    profile_id = get_current_profile_id()
    try:
        if "file" in request.files:
            file_obj = request.files["file"]
            csv_content = file_obj.read().decode("utf-8", errors="replace")
            dry_run = request.form.get("dry_run", "true").lower() not in ("0", "false", "no")
            raw_acc = request.form.get("account_id")
        else:
            data = request.get_json(silent=True) or {}
            csv_content = str(data.get("csv_content", ""))
            dry_run = bool(data.get("dry_run", True))
            raw_acc = data.get("account_id")
        account_id = int(raw_acc) if raw_acc is not None and str(raw_acc).isdigit() else None
        result = planner_service.import_csv(
            profile_id=profile_id,
            csv_content=csv_content,
            account_id=account_id,
            dry_run=dry_run,
        )
        return jsonify(result)
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception:
        return jsonify({"error": "Failed to import CSV statement."}), 500
