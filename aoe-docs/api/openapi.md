# OpenAPI 3.1 规范

文档站提供一份机器可读的 **OpenAPI 3.1.0** 规范，描述 AOE 列表接口的端点、参数、鉴权、响应包裹与数据模型。

- [下载 OpenAPI YAML 规范](/openapi/aoe-openapi.yaml)
- 导入 [Swagger Editor](https://editor.swagger.io/) 或 Postman：在对应工具中选择导入文件 / Import → File，选中上面的 YAML 即可。
- 规范中的 `CatalogItem` 数据模型与 SDK 的归一化结构一致；`AoeRawRecord` 描述接口原始字段。

::: tip 规范范围
本规范根据当前公开的接口行为与 AOE SDK 实现整理，只描述已验证的 `/cgi/orbital/aoe/list` 端点；接口后续变化时以官方说明为准。规范中的示例数值取自内置示例快照，仅用于说明字段含义。
:::

## 如何在项目中使用

- **Postman**：可以直接导入本 YAML 作为集合起点，或使用准备好的 [Postman 集合](/api/postman)。
- **代码生成**：用任意 OpenAPI 3.1 兼容的代码生成器生成客户端类型；但实际请求仍要注意列表响应的多种包裹结构，SDK 已帮你处理。
- **接口调试**：在支持 OpenAPI 的工具中填写 `Bearer <Token>` 即可发起请求。请使用工具的环境变量或密钥管理保存 Token，不要在导出文件里明文保存。

## 交互式浏览

下方内容直接从 `aoe-openapi.yaml` 解析渲染，包含接口操作、参数、响应示例与 `components.schemas` 数据模型：

<OpenApiViewer />

## 手工调用速查

```http
GET /cgi/orbital/aoe/list?channel=KY&format=json&catId=25544 HTTP/1.1
Host: spacemapper.cn
Authorization: Bearer <Token>
Accept: application/json
```

更多 curl 示例与常见报错排查见 [Postman 与 curl](/api/postman)。
