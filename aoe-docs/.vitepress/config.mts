import { defineConfig } from 'vitepress'

const repo = 'https://github.com/Openspace-ea/AOE-Beginner'

export default defineConfig({
  lang: 'zh-CN',
  title: 'AOE 文档',
  description:
    'AOE（ADS Orbital Elements）卫星轨道数据字段与格式文档：字段词典、JSON / TLE / OMM 映射、ECI / ECEF 转换速查、OpenAPI 规范与 Postman 集合。',
  base: '/aoe-docs/',
  appearance: 'force-dark',
  head: [
    ['meta', { name: 'theme-color', content: '#05070d' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/aoe-docs/logo.svg' }]
  ],
  sitemap: {
    hostname: 'https://openspace-ea.com'
  },
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'AOE 文档',
    nav: [
      { text: '指南', link: '/guide/', activeMatch: '/guide/' },
      { text: '字段词典', link: '/fields/', activeMatch: '/fields/' },
      { text: '格式与坐标系', link: '/formats/', activeMatch: '/formats/' },
      { text: 'API 与工具', link: '/api/', activeMatch: '/api/' },
      {
        text: '生态链接',
        items: [
          { text: 'AOE Beginner 教学站', link: 'https://openspace-ea.com/aoe-beginner/' },
          { text: 'AOE 每日快照', link: `${repo}/releases` },
          { text: 'AOE SDK（TypeScript）', link: `${repo}/tree/main/aoe-sdk/typescript` },
          { text: 'AOE SDK（Python）', link: `${repo}/tree/main/aoe-sdk/python` },
          { text: 'Awesome AOE 资源列表', link: 'https://github.com/Openspace-ea/awesome-aoe' },
          { text: 'GitHub 仓库', link: repo }
        ]
      }
    ],
    sidebar: {
      '/guide/': [
        {
          text: '开始',
          items: [
            { text: '文档导览', link: '/guide/' },
            { text: '每日快照与示例数据', link: '/guide/snapshots' }
          ]
        },
        {
          text: '延伸阅读',
          items: [
            { text: '字段词典', link: '/fields/' },
            { text: '数据格式与字段映射', link: '/formats/' },
            { text: '坐标系与转换速查', link: '/formats/coordinates' },
            { text: '社区与生态', link: '/resources' }
          ]
        }
      ],
      '/fields/': [
        {
          text: '字段词典',
          items: [
            { text: '19 个字段速查', link: '/fields/' },
            { text: '归一化与类型推断', link: '/fields/#归一化与类型推断' }
          ]
        },
        {
          text: '相关章节',
          items: [
            { text: 'JSON / TLE / OMM 映射', link: '/formats/' },
            { text: '派生量计算公式', link: '/formats/coordinates#派生量公式' }
          ]
        }
      ],
      '/formats/': [
        {
          text: '格式与坐标系',
          items: [
            { text: '数据格式与字段映射', link: '/formats/' },
            { text: '坐标系与转换速查', link: '/formats/coordinates' }
          ]
        },
        {
          text: '相关章节',
          items: [
            { text: '字段词典', link: '/fields/' },
            { text: 'API 参考', link: '/api/' },
            { text: 'SDK 使用指南', link: '/api/sdk' }
          ]
        }
      ],
      '/api/': [
        {
          text: 'API 与工具',
          items: [
            { text: 'API 参考', link: '/api/' },
            { text: 'OpenAPI 3.1 规范', link: '/api/openapi' },
            { text: 'Postman 与 curl', link: '/api/postman' },
            { text: 'SDK 使用指南', link: '/api/sdk' }
          ]
        },
        {
          text: '相关章节',
          items: [
            { text: '每日快照与示例数据', link: '/guide/snapshots' },
            { text: '数据格式与字段映射', link: '/formats/' }
          ]
        }
      ],
      '/resources': [
        {
          text: '社区与生态',
          items: [
            { text: '资源入口与链路', link: '/resources' },
            { text: '每日快照与示例数据', link: '/guide/snapshots' },
            { text: 'SDK 使用指南', link: '/api/sdk' }
          ]
        }
      ]
    },
    socialLinks: [{ icon: 'github', link: repo }],
    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索文档',
            buttonAriaLabel: '搜索文档'
          },
          modal: {
            noResultsText: '没有找到相关内容',
            resetButtonTitle: '清除查询条件',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭'
            }
          }
        }
      }
    },
    outline: {
      level: [2, 3],
      label: '本页目录'
    },
    docFooter: {
      prev: '上一篇',
      next: '下一篇'
    },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '菜单',
    darkModeSwitchLabel: '外观',
    langMenuLabel: '语言',
    footer: {
      message:
        '字段定义与示例基于 AOE SDK 0.1.0 与当前已公开的接口行为整理；接口细节以太空地图官方说明为准。',
      copyright: 'Openspace-ea · MIT License'
    }
  }
})
