import { HStack, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  containerBackground,
  font,
  foregroundStyle,
  padding,
} from "@expo/ui/swift-ui/modifiers";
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
      <VStack
        modifiers={[
          containerBackground("#080F18", "widget"),
          padding({ all: 14 }),
        ]}
      >
        {/* Header */}
        <HStack>
          <Text modifiers={[font({ size: 9, weight: "bold" }), foregroundStyle("#81ECFF")]}>
            AGENT CTRL
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 8 }), foregroundStyle("#4A6480")]}>
            V0.1
          </Text>
        </HStack>

        <Spacer />

        {/* Main Stat */}
        <VStack>
          <Text modifiers={[font({ size: 34, weight: "bold" }), foregroundStyle("#E8EEFC")]}>
            {props.activeCount}
          </Text>
          <Text modifiers={[font({ size: 8, weight: "bold" }), foregroundStyle("#6F7682")]}>
            TOTAL ONLINE
          </Text>
        </VStack>

        <Spacer />

        {/* Stats Row */}
        <HStack>
          <VStack>
            <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>RUNNING</Text>
            <Text modifiers={[font({ size: 12, weight: "bold" }), foregroundStyle("#10B981")]}>
              {props.workingCount}
            </Text>
          </VStack>
          <Spacer />
          <VStack>
            <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>BLOCKED</Text>
            <Text modifiers={[font({ size: 12, weight: "bold" }), foregroundStyle("#FF716C")]}>
              {props.blockedCount}
            </Text>
          </VStack>
        </HStack>
      </VStack>
    );
  }

  return (
    <VStack
      modifiers={[
        containerBackground("#080F18", "widget"),
        padding({ horizontal: 16, vertical: 12 }),
      ]}
    >
      {/* Header */}
      <HStack>
        <Text modifiers={[font({ size: 10, weight: "bold" }), foregroundStyle("#81ECFF")]}>
          AGENT CONTROL CENTER
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 8, weight: "semibold" }), foregroundStyle("#10B981")]}>
          ● SYSTEM ONLINE
        </Text>
      </HStack>

      <Spacer />

      {/* Main Grid */}
      <HStack>
        <VStack>
          <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>ACTIVE</Text>
          <Text modifiers={[font({ size: 26, weight: "bold" }), foregroundStyle("#E8EEFC")]}>
            {props.activeCount}
          </Text>
        </VStack>
        <Spacer />
        <VStack>
          <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>WORKING</Text>
          <Text modifiers={[font({ size: 26, weight: "bold" }), foregroundStyle("#81ECFF")]}>
            {props.workingCount}
          </Text>
        </VStack>
        <Spacer />
        <VStack>
          <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>BLOCKED</Text>
          <Text modifiers={[font({ size: 26, weight: "bold" }), foregroundStyle("#FF716C")]}>
            {props.blockedCount}
          </Text>
        </VStack>
      </HStack>

      <Spacer />

      {/* Footer info */}
      <HStack>
        <Text modifiers={[font({ size: 8 }), foregroundStyle("#4A6480")]}>
          {props.totalEvents} telemetry events logged
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 8 }), foregroundStyle("#6F7682")]}>
          v0.1.0
        </Text>
      </HStack>
    </VStack>
  );
};

const Widget = createWidget("AgentStatus", AgentStatusWidget);
export default Widget;
