import { HStack, Text, VStack } from "@expo/ui/swift-ui";
import { font, foregroundStyle } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

export type AgentStatusProps = {
  activeCount: number;
  workingCount: number;
  blockedCount: number;
  totalEvents: number;
};

const AgentStatusWidget = (props: AgentStatusProps, environment: WidgetEnvironment) => {
  "widget";

  if (environment.widgetFamily === "systemSmall") {
    return (
      <VStack>
        <Text modifiers={[font({ weight: "bold", size: 14 }), foregroundStyle("#81ECFF")]}>AGENTS</Text>
        <Text modifiers={[font({ weight: "bold", size: 32 }), foregroundStyle("#E8EEFC")]}>{props.activeCount}</Text>
        <Text modifiers={[font({ size: 10 }), foregroundStyle("#6F7682")]}>active</Text>
      </VStack>
    );
  }

  return (
    <VStack>
      <Text modifiers={[font({ weight: "bold", size: 13 }), foregroundStyle("#81ECFF")]}>AGENT CONTROL</Text>
      <HStack>
        <VStack>
          <Text modifiers={[font({ size: 10 }), foregroundStyle("#6F7682")]}>ACTIVE</Text>
          <Text modifiers={[font({ weight: "bold", size: 22 }), foregroundStyle("#E8EEFC")]}>{props.activeCount}</Text>
        </VStack>
        <VStack>
          <Text modifiers={[font({ size: 10 }), foregroundStyle("#6F7682")]}>WORKING</Text>
          <Text modifiers={[font({ weight: "bold", size: 22 }), foregroundStyle("#81ECFF")]}>{props.workingCount}</Text>
        </VStack>
        <VStack>
          <Text modifiers={[font({ size: 10 }), foregroundStyle("#6F7682")]}>BLOCKED</Text>
          <Text modifiers={[font({ weight: "bold", size: 22 }), foregroundStyle("#FF716C")]}>{props.blockedCount}</Text>
        </VStack>
      </HStack>
      <Text modifiers={[font({ size: 10 }), foregroundStyle("#6F7682")]}>{props.totalEvents} events</Text>
    </VStack>
  );
};

const Widget = createWidget("AgentStatus", AgentStatusWidget);
export default Widget;
