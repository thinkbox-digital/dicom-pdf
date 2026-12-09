package digital.thinkbox.dicompdf;

import java.text.BreakIterator;
import java.util.ArrayList;
import java.util.List;
import javafx.geometry.Point2D;
import javafx.scene.AccessibleRole;
import javafx.scene.Cursor;
import javafx.scene.Node;
import javafx.scene.Parent;
import javafx.scene.control.Control;
import javafx.scene.control.ScrollPane;
import javafx.scene.input.Clipboard;
import javafx.scene.input.ClipboardContent;
import javafx.scene.input.MouseButton;
import javafx.scene.input.MouseEvent;
import javafx.scene.shape.Path;
import javafx.scene.text.Text;
import javafx.scene.text.TextFlow;

/** Wrapped report text with selection drawn from JavaFX's own text layout. */
final class DesktopViewerReportText extends TextFlow {
    private final Text text = new Text();
    private final Path highlight = new Path();
    private int first;
    private int last;

    DesktopViewerReportText(String value, String style) {
        getStyleClass().add(style);
        text.getStyleClass().add("report-text");
        text.setMouseTransparent(true);
        highlight.getStyleClass().add("report-selection");
        highlight.setManaged(false);
        highlight.setMouseTransparent(true);
        getChildren().addAll(highlight, text);
        setCursor(Cursor.TEXT);
        setAccessibleRole(AccessibleRole.TEXT);
        setMinWidth(0);
        setPickOnBounds(true);
        setText(value);
    }

    void setText(String value) {
        if (text.getText().equals(value)) return;
        setSelection(0, 0);
        text.setText(value);
        setAccessibleText(value);
    }

    String value() { return text.getText(); }

    int position(double sceneX, double sceneY) {
        Point2D local = sceneToLocal(sceneX, sceneY);
        return Math.clamp(hitTest(local).getInsertionIndex(), 0, value().length());
    }

    void setSelection(int start, int end) {
        first = Math.min(start, end);
        last = Math.max(start, end);
        drawSelection();
    }

    String selectedText() { return value().substring(first, last); }

    @Override protected void layoutChildren() {
        super.layoutChildren();
        drawSelection();
    }

    private void drawSelection() {
        if (first == last) highlight.getElements().clear();
        else highlight.getElements().setAll(rangeShape(first, last));
    }

    static boolean copyText(String value) {
        var content = new ClipboardContent();
        content.putString(value);
        return Clipboard.getSystemClipboard().setContent(content);
    }

    /** Selects text across the styled blocks of a report or metadata view. */
    static final class Selection {
        private final Node content;
        private List<DesktopViewerReportText> blocks = List.of();
        private int anchorBlock, anchorOffset;
        private boolean dragging;

        Selection(Node eventRoot, Node content) {
            this.content = content;
            eventRoot.addEventFilter(MouseEvent.MOUSE_PRESSED, this::start);
            eventRoot.addEventFilter(MouseEvent.MOUSE_DRAGGED, this::extend);
            eventRoot.addEventFilter(MouseEvent.MOUSE_RELEASED, event -> dragging = false);
        }

        void selectAll() {
            clear();
            blocks = textBlocks();
            for (var block : blocks) block.setSelection(0, block.value().length());
        }

        boolean hasSelection() {
            return blocks.stream().anyMatch(block -> block.first != block.last);
        }

        boolean copy() {
            if (!hasSelection()) return false;
            var selected = blocks.stream().map(DesktopViewerReportText::selectedText)
                    .filter(value -> !value.isEmpty()).toList();
            return copyText(String.join("\n", selected));
        }

        void clear() {
            for (var block : blocks) block.setSelection(0, 0);
            blocks = List.of();
            dragging = false;
        }

        private List<DesktopViewerReportText> textBlocks() {
            var result = new ArrayList<DesktopViewerReportText>();
            collectText(content, result);
            return result;
        }

        private static void collectText(Node node, List<DesktopViewerReportText> result) {
            if (!node.isVisible()) return;
            if (node instanceof DesktopViewerReportText text) result.add(text);
            else if (node instanceof ScrollPane scroll) collectText(scroll.getContent(), result);
            else if (node instanceof Parent parent && !(node instanceof Control))
                for (Node child : parent.getChildrenUnmodifiable()) collectText(child, result);
        }

        private void start(MouseEvent event) {
            if (event.getButton() != MouseButton.PRIMARY) return;
            clear();
            if (!(event.getTarget() instanceof DesktopViewerReportText text)) return;
            var candidates = textBlocks();
            anchorBlock = candidates.indexOf(text);
            if (anchorBlock < 0) return;
            blocks = candidates;
            anchorOffset = text.position(event.getSceneX(), event.getSceneY());
            dragging = true;
            text.requestFocus();
            if (event.getClickCount() == 2) {
                var words = BreakIterator.getWordInstance();
                words.setText(text.value());
                int start = words.preceding(Math.min(anchorOffset + 1, text.value().length()));
                int end = words.following(anchorOffset);
                if (start >= 0 && end >= start) {
                    text.setSelection(start, end);
                    dragging = false;
                }
            }
            event.consume();
        }

        private void extend(MouseEvent event) {
            if (!dragging || !event.isPrimaryButtonDown()) return;
            double x = event.getSceneX(), y = event.getSceneY();
            int target = anchorBlock;
            double distance = Double.POSITIVE_INFINITY;
            for (int i = 0; i < blocks.size(); i++) {
                var block = blocks.get(i);
                var bounds = block.localToScene(block.getLayoutBounds());
                double separation = Math.max(0, Math.max(bounds.getMinY() - y, y - bounds.getMaxY()));
                if (separation < distance) {
                    target = i;
                    distance = separation;
                }
            }
            int offset = blocks.get(target).position(x, y);
            int first = Math.min(anchorBlock, target), last = Math.max(anchorBlock, target);
            for (int i = 0; i < blocks.size(); i++) {
                var block = blocks.get(i);
                if (i < first || i > last) block.setSelection(0, 0);
                else if (anchorBlock == target) block.setSelection(anchorOffset, offset);
                else block.setSelection(i == first ? (i == anchorBlock ? anchorOffset : offset) : 0,
                        i == last ? (i == anchorBlock ? anchorOffset : offset) : block.value().length());
            }
            event.consume();
        }
    }
}
