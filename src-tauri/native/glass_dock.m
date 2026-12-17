#include <stdbool.h>
#include <stdint.h>
#include <stdatomic.h>
#include <math.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

// Bit zero marks a foreground-active application. The remaining bits are a
// background epoch; a transient biometric sheet may resign active without
// entering background and must never extend the old epoch after suspension.
static _Atomic(uint64_t) og_archive_lifecycle;

void og_install_archive_lifecycle(void) {
    if (!NSThread.isMainThread) return;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        atomic_store(&og_archive_lifecycle,
            2 | (UIApplication.sharedApplication.applicationState == UIApplicationStateActive));
        NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
        [center addObserverForName:UIApplicationWillResignActiveNotification object:nil queue:nil
                       usingBlock:^(__unused NSNotification *n) {
            atomic_fetch_and(&og_archive_lifecycle, ~UINT64_C(1));
        }];
        [center addObserverForName:UIApplicationDidEnterBackgroundNotification object:nil queue:nil
                       usingBlock:^(__unused NSNotification *n) {
            atomic_fetch_and(&og_archive_lifecycle, ~UINT64_C(1));
            atomic_fetch_add(&og_archive_lifecycle, 2);
        }];
        [center addObserverForName:UIApplicationDidBecomeActiveNotification object:nil queue:nil
                       usingBlock:^(__unused NSNotification *n) {
            atomic_fetch_or(&og_archive_lifecycle, 1);
        }];
    });
}

uint64_t og_archive_foreground_epoch(void) {
    uint64_t value = atomic_load(&og_archive_lifecycle);
    return (value & 1) ? value & ~UINT64_C(1) : 0;
}

@interface OGPrivacyShield : UIView
@property(nonatomic, weak) WKWebView *web;
@property(nonatomic) NSUInteger revision;
@property(nonatomic) NSUInteger ticks;
@property(nonatomic) BOOL waitsForPinGate;
- (instancetype)initWithWeb:(WKWebView *)web;
- (void)resume:(NSNotification *)notice;
@end

@implementation OGPrivacyShield
- (instancetype)initWithWeb:(WKWebView *)web {
    if ((self = [super initWithFrame:web.bounds])) {
        self.web = web;
        self.backgroundColor = UIColor.blackColor;
        // The native dock can repaint after a background event. Keep its
        // labels and badges under the shield even if UIKit reorders views.
        self.layer.zPosition = 1024.0;
        self.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
        self.accessibilityElementsHidden = YES;
        self.hidden = YES;
        NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
        [center addObserver:self selector:@selector(cover:) name:UIApplicationDidEnterBackgroundNotification object:nil];
        [center addObserver:self selector:@selector(resume:) name:UIApplicationDidBecomeActiveNotification object:nil];
    }
    return self;
}

- (void)cover:(__unused NSNotification *)notice {
    self.revision++;
    self.ticks = 0;
    self.hidden = NO;
    [self.web bringSubviewToFront:self];
}

- (void)resume:(__unused NSNotification *)notice {
    if (self.hidden || !self.web) return;
    if (!self.waitsForPinGate) {
        self.hidden = YES;
        return;
    }
    NSUInteger revision = self.revision;
    if (self.ticks++ == 0) {
        [self.web evaluateJavaScript:@"window.dispatchEvent(new Event('nightgilt-native-resume'))" completionHandler:nil];
    }
    __weak OGPrivacyShield *weakSelf = self;
    // Keep the snapshot shield up until the web layer has rendered an opaque PIN gate.
    [self.web evaluateJavaScript:@"Boolean(document.querySelector('[data-slot=app-lock]'))" completionHandler:^(id result, NSError *error) {
        OGPrivacyShield *shield = weakSelf;
        if (!shield || shield.revision != revision || UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
        if (!error && [result isKindOfClass:NSNumber.class] && [result boolValue]) {
            shield.hidden = YES;
        } else if (shield.ticks < 40) {
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 100 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                OGPrivacyShield *next = weakSelf;
                if (next && next.revision == revision && UIApplication.sharedApplication.applicationState == UIApplicationStateActive) {
                    [next resume:nil];
                }
            });
        }
    }];
}
- (void)dealloc { [NSNotificationCenter.defaultCenter removeObserver:self]; }
@end

void og_set_privacy_shield(void *pointer, bool waitsForPinGate) {
    static char key;
    WKWebView *web = (__bridge WKWebView *)pointer;
    if (!web || !NSThread.isMainThread) return;
    OGPrivacyShield *shield = objc_getAssociatedObject(web, &key);
    // Protect app-switcher snapshots even when the PIN is off. The policy
    // changes only what must happen before the cover can be removed on resume.
    if (!shield) {
        shield = [[OGPrivacyShield alloc] initWithWeb:web];
        [web addSubview:shield];
        objc_setAssociatedObject(web, &key, shield, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
    if (shield.waitsForPinGate != waitsForPinGate) {
        shield.waitsForPinGate = waitsForPinGate;
        shield.revision++;
        shield.ticks = 0;
    }
    UIApplicationState state = UIApplication.sharedApplication.applicationState;
    if (state == UIApplicationStateBackground) {
        [shield cover:nil];
    } else if (state == UIApplicationStateActive && !waitsForPinGate) {
        shield.hidden = YES;
    }
}

// UIKit handles touch on the glass bar. The HTML links still own routing and
// are used directly for keyboard, accessibility, and non-native fallback.
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 260000
API_AVAILABLE(ios(26.0))
@interface OGGlassDock : UITabBar <UITabBarDelegate>
@property(nonatomic, weak) WKWebView *web;
@property(nonatomic, strong) NSTimer *lease;
@property(nonatomic, copy) NSArray<NSString *> *labels;
@property(nonatomic, copy) NSString *paintToken;
@property(nonatomic) BOOL keyboardVisible;
// The item the web last said is current. A tap the web refuses (a modal is
// up, the dock is covered) puts the bar back on it, so the native bar never
// shows a tab the app did not navigate to.
@property(nonatomic, weak) UITabBarItem *webSelectedItem;
- (instancetype)initWithWeb:(WKWebView *)web;
- (void)hide;
@end

@implementation OGGlassDock
- (instancetype)initWithWeb:(WKWebView *)web {
    if ((self = [super initWithFrame:CGRectZero])) {
        self.web = web;
        self.hidden = YES;
        self.itemPositioning = UITabBarItemPositioningFill;
        self.delegate = self;
        self.accessibilityElementsHidden = YES;
        self.isAccessibilityElement = NO;
        for (NSString *name in @[UIApplicationWillResignActiveNotification, UIKeyboardWillShowNotification, UIKeyboardWillHideNotification,
                                 UIAccessibilityVoiceOverStatusDidChangeNotification, UIAccessibilityReduceTransparencyStatusDidChangeNotification]) {
            [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(interrupted:) name:name object:nil];
        }
    }
    return self;
}
- (UIView *)hitTest:(CGPoint)point withEvent:(UIEvent *)event {
    for (UIView *hit = [super hitTest:point withEvent:event]; hit && hit != self; hit = hit.superview) {
        if ([hit isKindOfClass:UIControl.class]) return hit;
    }
    return nil;
}
- (void)tabBar:(UITabBar *)bar didSelectItem:(UITabBarItem *)item {
    NSUInteger index = [bar.items indexOfObjectIdenticalTo:item];
    UITabBarItem *previous = self.webSelectedItem;
    if (index >= 4 || self.hidden || !self.paintToken) {
        if (previous && bar.selectedItem != previous) bar.selectedItem = previous;
        return;
    }
    NSString *script = [NSString stringWithFormat:
        @"(()=>{if(document.querySelector('[aria-modal=true],dialog[open],.pswp,[data-slot=app-lock]'))return;"
         "const owner=document.querySelector('[data-native-painted=\"%@\"]');"
         "if(!owner||owner.closest('[inert],[data-covered],[data-leaving]'))return;"
         "const tab=owner.querySelectorAll('a[data-dock-tab]')[%lu];"
         "const r=tab?.getBoundingClientRect();"
         "if(r&&tab.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))){tab.click();return true;}return false;})()",
        self.paintToken, (unsigned long)index];
    __weak OGGlassDock *weakSelf = self;
    [self.web evaluateJavaScript:script completionHandler:^(id result, __unused NSError *error) {
        OGGlassDock *strongSelf = weakSelf;
        if (!strongSelf) return;
        BOOL clicked = [result isKindOfClass:NSNumber.class] && [result boolValue];
        // Refused: return to the tab the web is actually on. A click that went
        // through is confirmed by the next sync, which moves webSelectedItem.
        if (!clicked && previous && strongSelf.selectedItem != previous) strongSelf.selectedItem = previous;
    }];
}
- (void)interrupted:(NSNotification *)notice {
    if ([notice.name isEqualToString:UIKeyboardWillShowNotification]) self.keyboardVisible = YES;
    if ([notice.name isEqualToString:UIKeyboardWillHideNotification]) self.keyboardVisible = NO;
    [self hide];
}
- (void)hide {
    [self.lease invalidate]; self.lease = nil;
    if (self.hidden) return;
    self.hidden = YES;
    NSString *token = self.paintToken;
    self.paintToken = nil;
    // Restore only the fallback for this lease, never a newer handoff.
    if (token) {
        NSString *script = [NSString stringWithFormat:
            @"document.querySelectorAll('[data-native-painted=\"%@\"]').forEach(e=>e.removeAttribute('data-native-painted'))", token];
        [self.web evaluateJavaScript:script completionHandler:nil];
    }
}
- (void)dealloc { [[NSNotificationCenter defaultCenter] removeObserver:self]; [_lease invalidate]; }
@end

static BOOL OGValidPaintToken(id token) {
    if (![token isKindOfClass:NSString.class] || [token length] == 0 || [token length] > 48) return NO;
    NSCharacterSet *allowed = [NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdefghijklmnopqrstuvwxyz"];
    return [token rangeOfCharacterFromSet:allowed.invertedSet].location == NSNotFound;
}

static UIColor *OGColor(NSString *hex) {
    if (![hex isKindOfClass:NSString.class] || hex.length != 7 || ![hex hasPrefix:@"#"]) return nil;
    unsigned value = 0;
    NSScanner *scanner = [NSScanner scannerWithString:[hex substringFromIndex:1]];
    if (![scanner scanHexInt:&value] || !scanner.isAtEnd) return nil;
    return [UIColor colorWithRed:((value >> 16) & 255)/255.0 green:((value >> 8) & 255)/255.0 blue:(value & 255)/255.0 alpha:1];
}
static char dockKey;
#endif

// Called on the main thread through Tauri's public with_webview API.
bool og_set_glass_dock(void *pointer, const char *json) {
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 260000
    if (@available(iOS 26.0, *)) {
        WKWebView *web = (__bridge WKWebView *)pointer;
        if (!web || ![NSThread isMainThread]) return false;
        OGGlassDock *dock = objc_getAssociatedObject(web, &dockKey);
        if (!json || UIApplication.sharedApplication.applicationState != UIApplicationStateActive ||
            UIAccessibilityIsVoiceOverRunning() || UIAccessibilityIsReduceTransparencyEnabled() ||
            !web.window || web.hidden || dock.keyboardVisible || web.window.rootViewController.presentedViewController ||
            UIContentSizeCategoryIsAccessibilityCategory(web.traitCollection.preferredContentSizeCategory)) {
            [dock hide]; return false;
        }
        NSData *data = [[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding];
        NSDictionary *p = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL] : nil;
        if (![p isKindOfClass:NSDictionary.class]) { [dock hide]; return false; }
        id hideToken = p[@"hideToken"];
        if (hideToken) {
            if (OGValidPaintToken(hideToken) && [dock.paintToken isEqualToString:hideToken]) [dock hide];
            return false;
        }
        id paintToken = p[@"paintToken"];
        if (!OGValidPaintToken(paintToken)) { [dock hide]; return false; }
        id deadlineMs = p[@"paintDeadlineMs"];
        if (![deadlineMs isKindOfClass:NSNumber.class] || !isfinite([deadlineMs doubleValue])) return false;
        NSTimeInterval deadline = [deadlineMs doubleValue] / 1000.0;
        if (deadline <= NSDate.date.timeIntervalSince1970) return false;
        NSArray *rect = p[@"rect"], *labels = p[@"labels"], *dots = p[@"dots"];
        if (![rect isKindOfClass:NSArray.class] || rect.count != 5 || ![labels isKindOfClass:NSArray.class] || labels.count != 4 || ![dots isKindOfClass:NSArray.class] || dots.count != labels.count) { [dock hide]; return false; }
        for (id n in rect) if (![n isKindOfClass:NSNumber.class] || !isfinite([n doubleValue])) { [dock hide]; return false; }
        for (id n in labels) if (![n isKindOfClass:NSString.class] || [n length] > 80) { [dock hide]; return false; }
        for (id n in dots) if (![n isKindOfClass:NSNumber.class]) { [dock hide]; return false; }
        CGFloat viewport = [rect[4] doubleValue];
        if (viewport <= 0) { [dock hide]; return false; }
        CGFloat scale = web.bounds.size.width / viewport;
        CGRect frame = CGRectMake([rect[0] doubleValue]*scale, [rect[1] doubleValue]*scale,
                                  [rect[2] doubleValue]*scale, [rect[3] doubleValue]*scale);
        if (scale < 0.8 || scale > 1.2 || frame.size.height < 44 || frame.size.height > 90 ||
            frame.size.width < 245 || !CGRectContainsRect(web.bounds, frame)) { [dock hide]; return false; }
        UIColor *accent = OGColor(p[@"accent"]), *foreground = OGColor(p[@"foreground"]);
        if (!accent || !foreground || ![p[@"active"] isKindOfClass:NSNumber.class] || ![p[@"light"] isKindOfClass:NSNumber.class] || ![p[@"rtl"] isKindOfClass:NSNumber.class]) { [dock hide]; return false; }
        NSInteger active = [p[@"active"] integerValue];
        if (active < 0 || active >= (NSInteger)labels.count) { [dock hide]; return false; }
        // Same glyphs as the web dock (Phosphor SquaresFour, Lightning,
        // ChatCircle, User); the selected tab uses the filled variant, as the
        // web dock does, so the active tab reads the same on both.
        NSArray *symbols = @[@"square.grid.2x2", @"bolt", @"bubble.left", @"person"];
        NSArray *selectedSymbols = @[@"square.grid.2x2.fill", @"bolt.fill", @"bubble.left.fill", @"person.fill"];
        UIFont *font = [UIFont systemFontOfSize:10.5 weight:UIFontWeightMedium];
        for (NSString *label in labels) if ([label sizeWithAttributes:@{NSFontAttributeName:font}].width > frame.size.width/labels.count - 8) { [dock hide]; return false; }
        if (!dock) {
            dock = [[OGGlassDock alloc] initWithWeb:web];
            objc_setAssociatedObject(web, &dockKey, dock, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            [web addSubview:dock];
        }
        // The system bar includes the home-indicator inset in its frame.
        // Let UIKit apply its own horizontal margins on phones, rather than
        // applying system margins inside the already inset web capsule.
        if (web.bounds.size.width < 600) {
            frame.origin.x = CGRectGetMinX(web.bounds);
            frame.size.width = CGRectGetWidth(web.bounds);
        }
        frame.size.height = CGRectGetMaxY(web.bounds) - CGRectGetMinY(frame);
        if (!CGRectEqualToRect(dock.frame, frame)) dock.frame = frame;
        UISemanticContentAttribute direction = [p[@"rtl"] boolValue] ? UISemanticContentAttributeForceRightToLeft : UISemanticContentAttributeForceLeftToRight;
        if (dock.semanticContentAttribute != direction) dock.semanticContentAttribute = direction;
        UIUserInterfaceStyle style = [p[@"light"] boolValue] ? UIUserInterfaceStyleLight : UIUserInterfaceStyleDark;
        if (dock.overrideUserInterfaceStyle != style) dock.overrideUserInterfaceStyle = style;
        if (![dock.tintColor isEqual:accent]) dock.tintColor = accent;
        if (![dock.unselectedItemTintColor isEqual:foreground]) dock.unselectedItemTintColor = foreground;
        if (![dock.labels isEqualToArray:labels]) {
            NSMutableArray<UITabBarItem *> *items = [NSMutableArray arrayWithCapacity:labels.count];
            for (NSInteger i = 0; i < (NSInteger)labels.count; i++) {
                UIImage *symbol = [UIImage systemImageNamed:symbols[i]];
                if (!symbol) { [dock hide]; return false; }
                UIImage *selectedSymbol = [UIImage systemImageNamed:selectedSymbols[i]] ?: symbol;
                [items addObject:[[UITabBarItem alloc] initWithTitle:labels[i] image:symbol selectedImage:selectedSymbol]];
            }
            [dock setItems:items animated:NO];
            dock.labels = labels;
        }
        for (NSUInteger i = 0; i < labels.count; i++) {
            UITabBarItem *item = dock.items[i];
            if (![item.badgeColor isEqual:accent]) item.badgeColor = accent;
            NSString *badge = [dots[i] boolValue] ? @"" : nil;
            if (item.badgeValue != badge && ![item.badgeValue isEqualToString:badge]) item.badgeValue = badge;
        }
        UITabBarItem *selected = dock.items[active];
        dock.webSelectedItem = selected;
        if (dock.selectedItem != selected) {
            // A selection change that arrives from the web (a link, Back, a
            // restored tab stack) morphs the Liquid Glass selection capsule
            // across, the way a tap on the bar does, instead of jumping. Only
            // when the bar is already on screen and Reduce Motion is off.
            BOOL morph = !dock.hidden && dock.selectedItem != nil && !UIAccessibilityIsReduceMotionEnabled();
            if (morph) {
                [UIView animateWithDuration:0.35 delay:0 usingSpringWithDamping:0.82 initialSpringVelocity:0
                                    options:UIViewAnimationOptionBeginFromCurrentState | UIViewAnimationOptionAllowUserInteraction
                                 animations:^{ dock.selectedItem = selected; [dock layoutIfNeeded]; }
                                 completion:nil];
            } else {
                dock.selectedItem = selected;
            }
        }
        NSTimeInterval remaining = deadline - NSDate.date.timeIntervalSince1970;
        if (remaining <= 0) { [dock hide]; return false; }
        dock.paintToken = paintToken;
        if (web.subviews.lastObject != dock) [web bringSubviewToFront:dock];
        if (dock.hidden) dock.hidden = NO;
        [dock.lease invalidate];
        __weak OGGlassDock *weakDock = dock;
        dock.lease = [NSTimer scheduledTimerWithTimeInterval:MIN(1.5, remaining) repeats:NO block:^(__unused NSTimer *timer) { [weakDock hide]; }];
        return true;
    }
#endif
    return false;
}

// The private diagnostics build can copy only to this iPhone's clipboard.
// The token never travels through the app's web layer or any network request.
bool og_private_push_token_dialog(void *pointer, const char *token) {
    if (![NSThread isMainThread] || !pointer || !token ||
        UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return false;
    WKWebView *web = (__bridge WKWebView *)pointer;
    UIViewController *presenter = web.window.rootViewController;
    if (!presenter || presenter.presentedViewController || web.hidden) return false;
    NSString *value = [NSString stringWithUTF8String:token];
    if (!value.length) return false;
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"Private push test"
        message:@"Copy the device token and paste it only into Apple’s Push Notifications Console on this iPhone. The copy expires in two minutes."
        preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"Cancel" style:UIAlertActionStyleCancel handler:nil]];
    [alert addAction:[UIAlertAction actionWithTitle:@"Copy for Apple console" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action) {
        [UIPasteboard.generalPasteboard setItems:@[@{@"public.utf8-plain-text": value}]
            options:@{UIPasteboardOptionLocalOnly: @YES,
                      UIPasteboardOptionExpirationDate: [NSDate dateWithTimeIntervalSinceNow:120]}];
    }]];
    [presenter presentViewController:alert animated:YES completion:nil];
    return true;
}


// Read Dynamic Type from the actual iOS webview's trait environment.
double og_system_text_scale(void *pointer) {
    if (![NSThread isMainThread] || !pointer) return 0;
    WKWebView *web = (__bridge WKWebView *)pointer;
    UIFont *font = [UIFont preferredFontForTextStyle:UIFontTextStyleBody
                   compatibleWithTraitCollection:web.traitCollection];
    return font.pointSize / 17.0;
}
