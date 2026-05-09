from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter


def _stringify_blockers(blockers: list[Any] | None) -> list[str]:
    items = blockers or []
    if not items:
        return ["None"]
    out: list[str] = []
    for item in items:
        if isinstance(item, str):
            out.append(item)
        else:
            try:
                out.append(json.dumps(item, ensure_ascii=False))
            except Exception:
                out.append(str(item))
    return out


@dataclass
class LinearStates:
    backlog: str
    todo: str
    analysis_todo: str
    analysis_in_progress: str
    dev_in_progress: str
    review_in_progress: str
    qa_in_testing: str
    done: str
    label_analysis_in_progress: str
    label_analysis_done: str
    label_dev_done: str
    label_review_done: str
    label_qa_done: str
    label_done: str
    trigger: list[str] | None = None
    in_progress_state: str | None = None
    in_progress_label: str | None = None
    next_state: str | None = None
    done_label: str | None = None
    required_label_ids: list[str] | None = None
    required_assignee_id: str | None = None


class LinearTrackerAdapter(TrackerAdapter):
    def __init__(self, api_key: str, team_name: str, states: LinearStates, timeout_seconds: int = 30) -> None:
        if not api_key:
            raise ValueError("LINEAR_API_KEY is required")
        self.api_key = api_key
        self.team_name = team_name
        self.states = states
        self.timeout_seconds = timeout_seconds
        self.trigger_states = list(states.trigger or [])
        self.in_progress_state = states.in_progress_state or ""
        self.in_progress_label = states.in_progress_label or ""
        self.next_state = states.next_state or ""
        self.done_label = states.done_label or ""
        self.required_label_ids = states.required_label_ids or []
        self.required_assignee_id = states.required_assignee_id or None
        self._workflow_labels = {
            self.states.label_analysis_in_progress,
            self.states.label_analysis_done,
            self.states.label_dev_done,
            self.states.label_review_done,
            self.states.label_qa_done,
            self.states.label_done,
        }
        self._state_ids = self._load_state_ids()
        self._label_ids = self._load_label_ids()

    def fetch_ready_tasks(self, limit: int = 20) -> list[Task]:
        if self.trigger_states:
            query = """
            query FetchIssues($teamName: String!, $first: Int!, $states: [String!]) {
              issues(
                first: $first,
                filter: {
                  team: { name: { eq: $teamName } }
                  state: { name: { in: $states } }
                }
              ) {
                nodes {
                  id
                  identifier
                  title
                  description
                  priority
                  url
                  updatedAt
                  state { name }
                  labels { nodes { id name } }
                }
              }
            }
            """
            variables = {
                "teamName": self.team_name,
                "first": limit,
                "states": self.trigger_states,
            }
        else:
            query = """
            query FetchIssues($teamName: String!, $first: Int!) {
              issues(
                first: $first,
                filter: {
                  team: { name: { eq: $teamName } }
                }
              ) {
                nodes {
                  id
                  identifier
                  title
                  description
                  priority
                  url
                  updatedAt
                  state { name }
                  labels { nodes { id name } }
                }
              }
            }
            """
            variables = {
                "teamName": self.team_name,
                "first": limit,
            }
        data = self._graphql(query, variables)
        nodes = data.get("issues", {}).get("nodes", [])

        tasks: list[Task] = []
        for node in nodes:
            labels = [entry["name"] for entry in node.get("labels", {}).get("nodes", [])]
            label_ids = [entry["id"] for entry in node.get("labels", {}).get("nodes", [])]
            tasks.append(
                Task(
                    id=node["id"],
                    identifier=node["identifier"],
                    title=node["title"],
                    description=node.get("description") or "",
                    priority=node.get("priority") or 4,
                    state_name=node.get("state", {}).get("name", ""),
                    url=node.get("url", ""),
                    labels=labels,
                    metadata={"updatedAt": node.get("updatedAt"), "label_ids": label_ids},
                )
            )

        def state_rank(state_name: str) -> int:
            ranks = {
                self.in_progress_state: 0,
                self.states.analysis_in_progress: 1,
                self.states.analysis_todo: 2,
                self.states.todo: 3,
                self.states.backlog: 4,
            }
            return ranks.get(state_name, 10)

        def sort_key(task: Task) -> tuple[int, int, str]:
            return (
                state_rank(task.state_name),
                task.priority,
                task.metadata.get("updatedAt", ""),
            )

        return sorted(tasks, key=sort_key)

    def move_to_in_progress(self, task: Task) -> None:
        add_label_ids = list(self.required_label_ids)
        if self.in_progress_label:
            add_label_ids.append(self._get_label_id(self.in_progress_label))
        if task.state_name != self.in_progress_state and self.in_progress_state in self._state_ids:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.in_progress_state],
                add_label_ids=add_label_ids,
                assignee_id=self.required_assignee_id,
            )
            task.state_name = self.in_progress_state
        elif add_label_ids or self.required_assignee_id:
            self._update_issue(task.id, add_label_ids=add_label_ids, assignee_id=self.required_assignee_id)

    def publish_handoff(self, task: Task, result: ProviderResult) -> None:
        body = self._build_handoff_body(task, result)
        mutation = """
        mutation CreateComment($issueId: String!, $body: String!) {
          commentCreate(input: { issueId: $issueId, body: $body }) {
            success
          }
        }
        """
        self._graphql(mutation, {"issueId": task.id, "body": body})

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        if result.status == "success":
            self._handle_success_transition(task)
        elif result.status == "blocked":
            pass
        else:
            back_state = self.states.backlog
            if back_state and back_state in self._state_ids:
                self._update_issue(task.id, state_id=self._state_ids[back_state])

    def _handle_success_transition(self, task: Task) -> None:
        current_state = task.state_name
        if self.next_state in self._state_ids:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.next_state],
                add_label_ids=[self._get_label_id(self.done_label)] if self.done_label else [],
                remove_label_names=[self.in_progress_label] if self.in_progress_label else [],
            )
            return
        
        if current_state == self.states.analysis_in_progress:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.states.dev_in_progress],
                add_label_ids=[self._get_label_id(self.states.label_analysis_done)],
                remove_label_names=[self.states.label_analysis_in_progress]
            )
        elif current_state == self.states.dev_in_progress:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.states.review_in_progress],
                add_label_ids=[self._get_label_id(self.states.label_dev_done)],
                remove_label_names=[self.states.label_analysis_done]
            )
        elif current_state == self.states.review_in_progress:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.states.qa_in_testing],
                add_label_ids=[self._get_label_id(self.states.label_review_done)],
                remove_label_names=[self.states.label_dev_done]
            )
        elif current_state == self.states.qa_in_testing:
            self._update_issue(
                task.id,
                state_id=self._state_ids[self.states.done],
                add_label_ids=[self._get_label_id(self.states.label_qa_done)],
                remove_label_names=[self.states.label_review_done]
            )
            self._update_issue(
                task.id,
                add_label_ids=[self._get_label_id(self.states.label_done)],
                remove_label_names=[self.states.label_qa_done]
            )

    def _update_issue(
        self,
        issue_id: str,
        state_id: str | None = None,
        add_label_ids: list[str] | None = None,
        remove_label_names: list[str] | None = None,
        assignee_id: str | None = None,
    ) -> None:
        input_data: dict[str, Any] = {}
        if state_id:
            input_data["stateId"] = state_id
        if assignee_id:
            input_data["assigneeId"] = assignee_id
        
        if add_label_ids or remove_label_names:
            # Get current labels
            query = "query { issue(id: \"%s\") { labels { nodes { id name } } } }" % issue_id
            data = self._graphql(query, {})
            nodes = data.get("issue", {}).get("labels", {}).get("nodes", [])
            current_ids = [n["id"] for n in nodes]
            current_names = [n["name"] for n in nodes]
            
            new_ids = set(current_ids)
            if add_label_ids:
                for lid in add_label_ids:
                    new_ids.add(lid)
            if remove_label_names:
                # Remove by matching name (cleaner if IDs might change)
                for rname in remove_label_names:
                    # Find ID for this name in current labels
                    for n in nodes:
                        if n["name"] == rname:
                            if n["id"] in new_ids:
                                new_ids.remove(n["id"])
            
            input_data["labelIds"] = list(new_ids)

        mutation = """
        mutation UpdateIssue($issueId: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $issueId, input: $input) {
            success
          }
        }
        """
        self._graphql(mutation, {"issueId": issue_id, "input": input_data})

    def _get_label_id(self, name: str) -> str:
        lid = self._label_ids.get(name)
        if not lid:
            self._label_ids = self._load_label_ids()
            lid = self._label_ids.get(name)
        if not lid:
            raise ValueError(f"Label not found: {name}")
        return lid

    def _load_label_ids(self) -> dict[str, str]:
        query = """
        query TeamLabels($teamName: String!) {
          teams(filter: { name: { eq: $teamName } }) {
            nodes {
              labels {
                nodes {
                  id
                  name
                }
              }
            }
          }
        }
        """
        data = self._graphql(query, {"teamName": self.team_name})
        teams = data.get("teams", {}).get("nodes", [])
        if not teams:
            return {}
        label_nodes = teams[0].get("labels", {}).get("nodes", [])
        return {node["name"]: node["id"] for node in label_nodes}

    def _load_state_ids(self) -> dict[str, str]:
        query = """
        query TeamStates($teamName: String!) {
          teams(filter: { name: { eq: $teamName } }) {
            nodes {
              states {
                nodes {
                  id
                  name
                }
              }
            }
          }
        }
        """
        data = self._graphql(query, {"teamName": self.team_name})
        teams = data.get("teams", {}).get("nodes", [])
        if not teams:
            raise ValueError(f"Linear team not found: {self.team_name}")

        state_nodes = teams[0].get("states", {}).get("nodes", [])
        by_name = {node["name"]: node["id"] for node in state_nodes}

        # todo is optional now to support custom workflows that skip it
        required_keys = [
            self.states.backlog,
            # self.states.todo,  <-- made optional
            self.states.analysis_todo,
            self.states.analysis_in_progress,
            self.states.dev_in_progress,
            self.states.review_in_progress,
            self.states.qa_in_testing,
            self.states.done,
        ]
        for state in [self.in_progress_state, self.next_state, *self.trigger_states]:
            if state and state not in required_keys:
                required_keys.append(state)

        # Check for todo specifically but don't crash if it's missing from the team
        # as long as we have others.
        if self.states.todo in by_name:
            pass # todo exists, all good
        
        for required in required_keys:
            if required not in by_name:
                raise ValueError(f"Required Linear state missing for team {self.team_name}: {required}")
        return by_name

    def _graphql(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        payload = json.dumps({"query": query, "variables": variables}).encode("utf-8")
        request = urllib.request.Request(
            "https://api.linear.app/graphql",
            data=payload,
            headers={
                "Authorization": self.api_key,
                "Content-Type": "application/json",
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                raw = response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Linear API HTTP {exc.code}: {detail}") from exc

        blob = json.loads(raw)
        if blob.get("errors"):
            raise RuntimeError(f"Linear GraphQL error: {blob['errors']}")
        return blob.get("data", {})

    def _build_handoff_body(self, task: Task, result: ProviderResult) -> str:
        blocker_items = _stringify_blockers(result.blockers)
        blockers = "\n".join(f"- {item}" for item in blocker_items)
        meta = result.run_meta or {}
        run_meta_line = ""
        if meta:
            meta_parts = []
            for k in ("session_id", "model", "provider", "sandbox", "workdir"):
                v = meta.get(k)
                if v:
                    meta_parts.append(f"{k}={v}")
            if meta_parts:
                run_meta_line = f"- Runtime: {', '.join(meta_parts)}\n"
        return (
            "### Supervisor Handoff\n"
            f"- Task: {task.identifier} - {task.title}\n"
            f"- Status: {result.status}\n"
            f"- Summary: {result.summary}\n"
            f"{run_meta_line}"
            "\n"
            "#### Impact Analysis\n"
            f"- Changes made: {result.summary}\n"
            f"- Risks identified: {', '.join(blocker_items)}\n"
            f"- Test results/scenarios: {result.next_action or 'Provider did not report test results.'}\n"
            "\n"
            "#### Blockers\n"
            f"{blockers}\n"
            "\n"
            "#### Next Action\n"
            f"- {result.next_action or 'Continue from latest context.'}\n"
        )
