import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  getSysInfo,
  getCliInstallStatus,
  getGitProjects,
  getAgents,
  getAgentStates,
} from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

export function useSysInfoQuery() {
  return useQuery({
    queryKey: ["sysInfo"],
    queryFn: () => getSysInfo(),
    refetchInterval: 5000,
  });
}

export function useCliInstallStatusQuery() {
  return useQuery({
    queryKey: ["cliInstallStatus"],
    queryFn: () => getCliInstallStatus(),
    refetchInterval: 5000,
  });
}

export function useGitProjectsQuery() {
  return useQuery({
    queryKey: ["gitProjects"],
    queryFn: () => getGitProjects(),
  });
}

export function useAgentsQuery() {
  const { setAgents } = useAgentStore();
  const query = useQuery({
    queryKey: ["agents"],
    queryFn: () => getAgents(),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (query.data) {
      setAgents(query.data);
    }
  }, [query.data, setAgents]);

  return query;
}

export function useAgentStatesQuery() {
  const { setAgentStates } = useAgentStore();
  const query = useQuery({
    queryKey: ["agentStates"],
    queryFn: () => getAgentStates(),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (query.data) {
      setAgentStates(query.data);
    }
  }, [query.data, setAgentStates]);

  return query;
}
