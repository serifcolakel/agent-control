from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from .models import ProviderResult, Task
from .tracker_base import TrackerAdapter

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
        body = (result.raw_output or result.summary or "").strip()
        if not body:
            return
        mutation = """
        mutation CreateComment($issueId: String!, $body: String!) {
          commentCreate(input: { issueId: $issueId, body: $body }) {
            success
          }
        }
        """
        self._graphql(mutation, {"issueId": task.id, "body": body})

    def move_after_result(self, task: Task, result: ProviderResult) -> None:
        add_label_ids: list[str] = []
        remove_label_names: list[str] = []
        if self.next_state in self._state_ids:
            state_id = self._state_ids[self.next_state]
        else:
            state_id = None
        if self.done_label:
            add_label_ids.append(self._get_label_id(self.done_label))
        if self.in_progress_label:
            remove_label_names.append(self.in_progress_label)
        if state_id or add_label_ids or remove_label_names:
            self._update_issue(
                task.id,
                state_id=state_id,
                add_label_ids=add_label_ids,
                remove_label_names=remove_label_names,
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
            query = "query GetIssueLabels($issueId: String!) { issue(id: $issueId) { labels { nodes { id name } } } }"
            data = self._graphql(query, {"issueId": issue_id})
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

        # Critical states that must exist for basic operation
        critical_keys = [self.states.done]
        
        # Optional/Workflow states
        workflow_keys = [
            self.states.backlog,
            self.states.analysis_todo,
            self.states.analysis_in_progress,
            self.states.dev_in_progress,
            self.states.review_in_progress,
            self.states.qa_in_testing,
        ]
        
        for state in [self.in_progress_state, self.next_state, *self.trigger_states]:
            if state and state not in critical_keys and state not in workflow_keys:
                workflow_keys.append(state)

        for critical in critical_keys:
            if critical not in by_name:
                raise ValueError(f"Critical Linear state missing for team {self.team_name}: {critical}")
        
        for optional in workflow_keys:
            if optional and optional not in by_name:
                # Log warning but don't crash
                import logging
                logging.warning(f"Optional Linear state missing for team {self.team_name}: {optional}")
                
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
