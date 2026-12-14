#include <stdbool.h>
#include <math.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

@interface OGPrivacyShield : UIView
@property(nonatomic, weak) WKWebView *web;
@property(nonatomic) NSUInteger revision;
@property(nonatomic) NSUInteger ticks;
- (instancetype)initWithWeb:(WKWebView *)web;
- (void)resume:(NSNotification *)notice;
@end

@implementation OGPrivacyShield
- (instancetype)initWithWeb:(WKWebView *)web {
    if ((self = [super initWithFrame:web.bounds])) {
        self.web = web;
        self.backgroundColor = UIColor.blackColor;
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

void og_set_privacy_shield(void *pointer, bool enabled) {
    static char key;
    WKWebView *web = (__bridge WKWebView *)pointer;
    if (!web || !NSThread.isMainThread) return;
    OGPrivacyShield *shield = objc_getAssociatedObject(web, &key);
    if (!enabled) {
        shield.revision++;
        [shield removeFromSuperview];
        objc_setAssociatedObject(web, &key, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        return;
    }
    if (!shield) {
        shield = [[OGPrivacyShield alloc] initWithWeb:web];
        [web addSubview:shield];
        objc_setAssociatedObject(web, &key, shield, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
}

// Visual-only native chrome. The existing HTML links remain the sole input
// and accessibility targets, including the existing route and history logic.
#if __IPHONE_OS_VERSION_MAX_ALLOWED >= 260000
API_AVAILABLE(ios(26.0))
@interface OGGlassDock : UIVisualEffectView
@property(nonatomic, weak) WKWebView *web;
@property(nonatomic, strong) NSTimer *lease;
@property(nonatomic, strong) UITabBar *tabBar;
@property(nonatomic, strong) UIView *selection;
@property(nonatomic, copy) NSArray<NSString *> *labels;
@property(nonatomic, copy) NSString *glassColor;
@property(nonatomic) BOOL keyboardVisible;
- (instancetype)initWithWeb:(WKWebView *)web;
- (void)hide;
@end

@implementation OGGlassDock
- (instancetype)initWithWeb:(WKWebView *)web {
    UIGlassEffect *effect = [UIGlassEffect effectWithStyle:UIGlassEffectStyleRegular];
    if ((self = [super initWithEffect:effect])) {
        self.web = web;
        self.cornerConfiguration = [UICornerConfiguration capsuleConfiguration];
        self.userInteractionEnabled = NO;
        self.accessibilityElementsHidden = YES;
        self.isAccessibilityElement = NO;
        self.selection = [[UIView alloc] init];
        self.selection.layer.cornerCurve = kCACornerCurveContinuous;
        [self.contentView addSubview:self.selection];
        self.tabBar = [[UITabBar alloc] init];
        self.tabBar.itemPositioning = UITabBarItemPositioningFill;
        self.tabBar.translatesAutoresizingMaskIntoConstraints = NO;
        UITabBarAppearance *appearance = [[UITabBarAppearance alloc] init];
        [appearance configureWithTransparentBackground];
        appearance.selectionIndicatorImage = [[UIImage alloc] init];
        self.tabBar.standardAppearance = appearance;
        self.tabBar.scrollEdgeAppearance = appearance;
        [self.contentView addSubview:self.tabBar];
        [NSLayoutConstraint activateConstraints:@[
            [self.tabBar.leadingAnchor constraintEqualToAnchor:self.contentView.leadingAnchor constant:3],
            [self.tabBar.trailingAnchor constraintEqualToAnchor:self.contentView.trailingAnchor constant:-3],
            [self.tabBar.topAnchor constraintEqualToAnchor:self.contentView.topAnchor constant:2],
            [self.tabBar.bottomAnchor constraintEqualToAnchor:self.contentView.bottomAnchor constant:-2]
        ]];
        for (NSString *name in @[UIApplicationWillResignActiveNotification, UIKeyboardWillShowNotification, UIKeyboardWillHideNotification,
                                 UIAccessibilityVoiceOverStatusDidChangeNotification, UIAccessibilityReduceTransparencyStatusDidChangeNotification]) {
            [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(interrupted:) name:name object:nil];
        }
    }
    return self;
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
    // Native interruption must restore the HTML paint even if the JS heartbeat stalls.
    [self.web evaluateJavaScript:@"document.querySelectorAll('[data-native-painted]').forEach(e=>e.removeAttribute('data-native-painted'))" completionHandler:nil];
}
- (void)dealloc { [[NSNotificationCenter defaultCenter] removeObserver:self]; [_lease invalidate]; }
@end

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
        UIColor *tint = OGColor(p[@"glass"]), *accent = OGColor(p[@"accent"]), *foreground = OGColor(p[@"foreground"]);
        if (!tint || !accent || !foreground || ![p[@"active"] isKindOfClass:NSNumber.class] || ![p[@"light"] isKindOfClass:NSNumber.class] || ![p[@"rtl"] isKindOfClass:NSNumber.class]) { [dock hide]; return false; }
        NSInteger active = [p[@"active"] integerValue];
        if (active < 0 || active >= (NSInteger)labels.count) { [dock hide]; return false; }
        NSArray *symbols = @[@"square.grid.2x2", @"bolt", @"bubble.left", @"person"];
        UIFont *font = [UIFont systemFontOfSize:10.5 weight:UIFontWeightMedium];
        for (NSString *label in labels) if ([label sizeWithAttributes:@{NSFontAttributeName:font}].width > frame.size.width/labels.count - 8) { [dock hide]; return false; }
        if (!dock) {
            dock = [[OGGlassDock alloc] initWithWeb:web];
            objc_setAssociatedObject(web, &dockKey, dock, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
            [web addSubview:dock];
        }
        dock.frame = frame;
        BOOL rtl = [p[@"rtl"] boolValue];
        dock.tabBar.semanticContentAttribute = rtl ? UISemanticContentAttributeForceRightToLeft : UISemanticContentAttributeForceLeftToRight;
        dock.overrideUserInterfaceStyle = [p[@"light"] boolValue] ? UIUserInterfaceStyleLight : UIUserInterfaceStyleDark;
        if (![dock.glassColor isEqualToString:p[@"glass"]]) {
            UIGlassEffect *glass = [UIGlassEffect effectWithStyle:UIGlassEffectStyleRegular];
            glass.tintColor = [tint colorWithAlphaComponent:0.08];
            dock.effect = glass;
            dock.glassColor = p[@"glass"];
        }
        dock.tabBar.tintColor = accent;
        dock.tabBar.unselectedItemTintColor = foreground;
        if (![dock.labels isEqualToArray:labels]) {
            NSMutableArray<UITabBarItem *> *items = [NSMutableArray arrayWithCapacity:labels.count];
            UIImageSymbolConfiguration *configuration = [UIImageSymbolConfiguration configurationWithPointSize:20 weight:UIImageSymbolWeightRegular];
            for (NSInteger i = 0; i < (NSInteger)labels.count; i++) {
                UIImage *symbol = [UIImage systemImageNamed:symbols[i] withConfiguration:configuration];
                if (!symbol) { [dock hide]; return false; }
                [items addObject:[[UITabBarItem alloc] initWithTitle:labels[i] image:symbol selectedImage:symbol]];
            }
            [dock.tabBar setItems:items animated:NO];
            dock.labels = labels;
        }
        for (NSUInteger i = 0; i < labels.count; i++) {
            UITabBarItem *item = dock.tabBar.items[i];
            item.badgeColor = accent;
            item.badgeValue = [dots[i] boolValue] ? @"" : nil;
        }
        dock.tabBar.selectedItem = dock.tabBar.items[active];
        CGFloat tabWidth = (frame.size.width - 6) / labels.count;
        NSUInteger visualIndex = rtl ? labels.count - 1 - active : active;
        CGRect selection = CGRectMake(6 + tabWidth * visualIndex, 4, tabWidth - 6, frame.size.height - 8);
        dock.selection.backgroundColor = [foreground colorWithAlphaComponent:0.12];
        dock.selection.layer.cornerRadius = selection.size.height / 2;
        if (!CGRectEqualToRect(dock.selection.frame, selection)) {
            if (CGRectIsEmpty(dock.selection.frame) || UIAccessibilityIsReduceMotionEnabled()) {
                dock.selection.frame = selection;
            } else {
                [UIView animateWithDuration:0.28 delay:0
                                    options:UIViewAnimationOptionBeginFromCurrentState | UIViewAnimationOptionCurveEaseInOut
                                 animations:^{ dock.selection.frame = selection; }
                                 completion:nil];
            }
        }
        [web bringSubviewToFront:dock]; dock.hidden = NO;
        [dock.lease invalidate];
        __weak OGGlassDock *weakDock = dock;
        dock.lease = [NSTimer scheduledTimerWithTimeInterval:1.5 repeats:NO block:^(__unused NSTimer *timer) { [weakDock hide]; }];
        return true;
    }
#endif
    return false;
}
