#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#include <assert.h>
#include <string.h>

extern bool semidone_set_zen_panel(void *webview, const char *json);
static NSButton *buttonWithLabel(NSView *view, NSString *label) {
    if ([view isKindOfClass:NSButton.class] && [[view accessibilityLabel] isEqualToString:label]) return (NSButton *)view;
    for (NSView *child in view.subviews) { NSButton *result = buttonWithLabel(child, label); if (result) return result; }
    return nil;
}
static NSTextField *labelWithTitle(NSView *view, NSString *title) {
    if ([view isKindOfClass:NSTextField.class] && [((NSTextField *)view).stringValue isEqualToString:title]) return (NSTextField *)view;
    for (NSView *child in view.subviews) {
        NSTextField *result = labelWithTitle(child, title);
        if (result) return result;
    }
    return nil;
}
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 380, 360)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        window.releasedWhenClosed = NO;
        window.opaque = NO; window.backgroundColor = NSColor.clearColor;
        WKWebView *webview = [[WKWebView alloc] initWithFrame:window.contentView.bounds];
        [window.contentView addSubview:webview];
        const char *payload = "{\"appearance\":{\"backgroundColor\":\"#112233\",\"backgroundOpacity\":25,\"textColor\":\"#ffffff\",\"rowColor\":\"#ffffff\",\"rowOpacity\":8,\"fontSize\":15},\"pinned\":false,\"tasks\":[{\"id\":\"one\",\"title\":\"Test task\",\"busy\":false}]}";
        assert(semidone_set_zen_panel((__bridge void *)webview, payload));
        assert(webview.hidden);
        NSView *panel = window.contentView.subviews.lastObject;
        assert(!panel.opaque);
        assert(buttonWithLabel(panel, @"Zen Mode Appearance"));
        assert(buttonWithLabel(panel, @"Complete: Test task"));
        NSButton *complete = buttonWithLabel(panel, @"Complete: Test task");
        [complete performClick:nil];
        assert(!complete.enabled);
        assert(semidone_set_zen_panel((__bridge void *)webview, payload));
        assert(buttonWithLabel(panel, @"Complete: Test task").enabled);
        const char *localized = "{\"labels\":{\"settings\":\"Zen 模式配置\"},\"tasks\":[{\"id\":\"one\",\"title\":\"Test task\",\"actionLabel\":\"完成：Test task\",\"subtasks\":{\"caption\":\"1/2\",\"label\":\"子任务 1/2\"}}]}";
        assert(semidone_set_zen_panel((__bridge void *)webview, localized));
        assert(buttonWithLabel(panel, @"Zen 模式配置"));
        assert(buttonWithLabel(panel, @"完成：Test task"));
        NSButton *subtasks = buttonWithLabel(panel, @"子任务 1/2");
        assert(subtasks && subtasks.enabled && [subtasks.title isEqualToString:@"1/2"]);
        assert(!subtasks.image && NSMaxX(labelWithTitle(panel, @"Test task").frame) < NSMinX(subtasks.frame));
        BOOL hasFonts = [NSBundle.mainBundle URLForResource:@"inter" withExtension:@"woff2" subdirectory:@"ZenFonts"] != nil;
        if (argc > 1 && strcmp(argv[1], "--require-fonts") == 0) assert(hasFonts);
        if (hasFonts) {
            const char *fonts = "{\"brandFont\":\"inter\",\"taskFont\":{\"en\":\"lora\",\"zh\":\"lxgw-wenkai\"},\"tasks\":[{\"id\":\"one\",\"title\":\"Test 中国\"}]}";
            assert(semidone_set_zen_panel((__bridge void *)webview, fonts));
            assert([labelWithTitle(panel, @"SemiDone").font.fontName hasPrefix:@"Inter"]);
            NSAttributedString *title = labelWithTitle(panel, @"Test 中国").attributedStringValue;
            NSFont *latin = [title attribute:NSFontAttributeName atIndex:0 effectiveRange:NULL];
            assert([latin.fontName hasPrefix:@"Lora"]);
            for (NSUInteger index = 5; index <= 6; index++) {
                NSFont *font = [title attribute:NSFontAttributeName atIndex:index effectiveRange:NULL];
                assert([font.fontName hasPrefix:@"LXGWWenKaiLite"]);
                assert([font.coveredCharacterSet characterIsMember:[title.string characterAtIndex:index]]);
            }
            assert(semidone_set_zen_panel((__bridge void *)webview, "{\"brandFont\":\"jetbrains-mono\"}"));
            assert([labelWithTitle(panel, @"SemiDone").font.fontName hasPrefix:@"JetBrainsMono"]);
            puts("Native Zen bundled Latin and mixed Chinese font runs passed");
        }
        assert(semidone_set_zen_panel((__bridge void *)webview, payload));
        for (NSNumber *width in @[@280, @380, @650]) {
            [panel setFrameSize:NSMakeSize(width.doubleValue, 360)];
            [panel layout];
            NSArray *labels = @[@"Zen Mode Appearance", @"Pin window on top", @"Return to full mode", @"Quit app"];
            CGFloat previousRight = 0;
            for (NSString *label in labels) {
                NSButton *button = buttonWithLabel(panel, label);
                assert(button && button.frame.size.width == 27 && button.frame.size.height == 27);
                assert(NSMinX(button.frame) >= previousRight && NSMaxX(button.frame) <= width.doubleValue);
                previousRight = NSMaxX(button.frame);
            }
        }
        // Verify the native label preserves the frontend's scaled font size.
        for (NSNumber *size in @[@10.8, @15, @36.4]) {
            NSString *scaledPayload = [[NSString stringWithUTF8String:payload]
                stringByReplacingOccurrencesOfString:@"\"fontSize\":15"
                withString:[NSString stringWithFormat:@"\"fontSize\":%@", size]];
            assert(semidone_set_zen_panel((__bridge void *)webview, scaledPayload.UTF8String));
            NSTextField *label = labelWithTitle(panel, @"Test task");
            assert(label && fabs(label.font.pointSize - size.doubleValue) < .001);
            assert(label.frame.size.height >= label.font.pointSize);
        }
        assert(semidone_set_zen_panel((__bridge void *)webview, NULL));
        assert(!webview.hidden);
        assert(window.contentView.subviews.count == 1);
        [window close];
        puts("Native Zen panel lifecycle passed");
    }
    return 0;
}
