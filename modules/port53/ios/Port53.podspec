Pod::Spec.new do |s|
 s.name = 'Port53'
 s.version = '1.1.0'
 s.summary = 'Network diagnostics for port53'
 s.description = s.summary
 s.author = 'port53'
 s.homepage = 'https://github.com/iret33/port53'
 s.license = 'MIT'
 s.platforms = { :ios => '16.4' }
 s.source = { git: '' }
 s.static_framework = true
 s.dependency 'ExpoModulesCore'
 s.frameworks = 'Network', 'NetworkExtension'
 s.source_files = '**/*.{h,c,swift}'
 s.public_header_files = 'p53net.h'
 # Lets the Swift files see p53net.h through the pod's own module.
 s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
 s.swift_version = '5.9'
end
