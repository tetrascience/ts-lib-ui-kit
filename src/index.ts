// Main styles export
import "@/index.css";

// Composed
export * from "@/components/composed/AppShellSimple";
export * from "@/components/composed/CodeDiff";
export * from "@/components/composed/FormPatterns";
export * from "@/components/composed/StatCard";
export * from "@/components/composed/DataAppShell";
export * from "@/components/composed/TopBar";
export * from "@/components/composed/UserMenu";
export * from "@/components/composed/Chat";
export * from "@/components/composed/PlateMapEditor";
export * from "@/components/composed/ConfirmDialog";
export * from "@/components/composed/RichListItem";
export * from "@/components/composed/EmptyState";
export * from "@/components/composed/ProcessFlow";
export * from "@/components/composed/AssistantLayout";
export * from "@/components/composed/MoleculeStructure";
export * from "@/components/composed/PageHeader";
export * from "@/components/composed/Chart";

// Tetra Data Platform (TDP) Specific
export * from "@/components/composed/TdpSearch";
export * from "@/components/composed/tdp-link";
export * from "@/components/composed/tdp-url";

// Charts
export * from "@/components/charts/AreaPlot";
export * from "@/components/charts/ChartTooltip";
export * from "@/components/charts/BarChart";
export * from "@/components/charts/BoxPlot";
export * from "@/components/charts/Chromatogram";
export * from "@/components/charts/StackedChromatogram";
export * from "@/components/charts/Electropherogram";
export * from "@/components/charts/Histogram";
export * from "@/components/charts/LinePlot";
export * from "@/components/charts/PieChart";
export * from "@/components/charts/PlateMap";
export * from "@/components/charts/ScatterPlot";
export * from "@/components/charts/ScatterPlotInteractive";

// ui
export * from "@/components/ui/accordion";
export * from "@/components/ui/alert";
export * from "@/components/ui/alert-dialog";
export * from "@/components/ui/aspect-ratio";
export * from "@/components/ui/avatar";
export * from "@/components/ui/badge";
export * from "@/components/ui/banner";
export * from "@/components/ui/breadcrumb";
export * from "@/components/ui/button";
export * from "@/components/ui/button-group";
export * from "@/components/ui/calendar";
export * from "@/components/ui/card";
export * from "@/components/ui/carousel";
export * from "@/components/ui/checkbox";
export * from "@/components/ui/collapsible";
export * from "@/components/ui/combobox";
export * from "@/components/ui/command";
export * from "@/components/ui/context-menu";
export * from "@/components/ui/data-table";
export * from "@/components/ui/dialog";
export * from "@/components/ui/dropdown-menu";
export * from "@/components/ui/field";
export * from "@/components/ui/hover-card";
export * from "@/components/ui/input";
export * from "@/components/ui/input-group";
export * from "@/components/ui/item";
export * from "@/components/ui/kbd";
export * from "@/components/ui/label";
export * from "@/components/ui/menubar";
export * from "@/components/ui/navigation-menu";
export * from "@/components/ui/popover";
export * from "@/components/ui/progress";
export * from "@/components/ui/radio-group";
export * from "@/components/ui/resizable";
export * from "@/components/ui/scroll-area";
export * from "@/components/ui/select";
export * from "@/components/ui/separator";
export * from "@/components/ui/sheet";
export * from "@/components/ui/sidebar";
export * from "@/components/ui/skeleton";
export * from "@/components/ui/slider";
export * from "@/components/ui/snippet";
export * from "@/components/ui/sonner";
export * from "@/components/ui/spinner";
export * from "@/components/ui/switch";
export * from "@/components/ui/table";
export * from "@/components/ui/tabs";
export * from "@/components/ui/text";
export * from "@/components/ui/textarea";
export * from "@/components/ui/toggle";
export * from "@/components/ui/toggle-group";
export * from "@/components/ui/toolbar";
export * from "@/components/ui/tooltip";
export * from "@/components/ui/tree";
export * from "@/components/ui/code-editor";
export * from "@/components/ui/tetra-molecule-icon";
export * from "@/components/ui/tetrascience-icon";

// AI
export * from "@/components/ai/attachments";
export * from "@/components/ai/chain-of-thought";
export * from "@/components/ui/code-block";
export * from "@/components/ai/confirmation";
export * from "@/components/ai/context";
export * from "@/components/ai/conversation";
export * from "@/components/ai/inline-citation";
export * from "@/components/ai/message";
export * from "@/components/ai/model-selector";
export * from "@/components/ai/prompt-input";
export * from "@/components/ai/queue";
export * from "@/components/ai/reasoning";
export * from "@/components/ai/shimmer";
export * from "@/components/ai/sources";
export * from "@/components/ai/speech-input";
export * from "@/components/ai/stream-status";
export * from "@/components/ai/suggestion";
export * from "@/components/ai/task";
export * from "@/components/ai/tool";

// Utils
export * from "@/utils/colors";
// Extend the slim code-highlighting language set (SW-2007)
export { getSupportedCodeBlockLanguages, registerCodeBlockLanguage } from "@/lib/shiki";
